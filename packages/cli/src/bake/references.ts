export interface Reference {
  kind:
    | 'menu'
    | 'part-theme-attr'
    | 'site-url'
    | 'image'
    | 'uploads-url'
    | 'synced-pattern'
    | 'numeric-ref'
  line: number // 1-based line in the database content
  detail: string
  fixable: boolean // true for menu, part-theme-attr and site-url; false = a flag
}

const COMMENT_RE = /<!--\s+(\/)?wp:([a-z0-9-]+(?:\/[a-z0-9-]+)?)\s*(\{.*?\})?\s*(\/)?-->/g
const URL_RE = /https?:\/\/[^\s"'<>)\\]+/g
const IMAGE_BLOCKS = new Set(['image', 'cover', 'media-text'])
const SPECIFIC_BLOCKS = new Set(['navigation', 'block', 'template-part', ...IMAGE_BLOCKS])

const isNumber = (value: unknown): value is number => typeof value === 'number'

function ownUrl(url: string, base: string): boolean {
  if (!url.startsWith(base)) return false
  const next = url.charAt(base.length)
  return next === '' || next === '/' || next === '?' || next === '#'
}

export function scanReferences(content: string, homeUrl: string): Reference[] {
  const base = homeUrl.replace(/\/+$/, '')
  const refs: Reference[] = []
  const stack: Array<{ name: string; image: boolean }> = []

  content.split('\n').forEach((text, index) => {
    const line = index + 1
    let sameLineImage = false

    const rest = text.replace(
      COMMENT_RE,
      (_m, closing?: string, name?: string, json?: string, selfClosing?: string) => {
        const blockName = name as string
        if (closing) {
          const at = stack.map((s) => s.name).lastIndexOf(blockName)
          if (at !== -1) stack.length = at
          return ' '
        }

        let attrs: Record<string, unknown> = {}
        if (json) {
          try {
            const parsed: unknown = JSON.parse(json)
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              attrs = parsed as Record<string, unknown>
            }
          } catch {
            // malformed attributes: skip them, the line is still scanned for URLs
          }
        }

        let image = false
        if (blockName === 'navigation' && isNumber(attrs.ref)) {
          refs.push({ kind: 'menu', line, detail: `menu ${attrs.ref}`, fixable: true })
        } else if (blockName === 'template-part' && typeof attrs.theme === 'string') {
          refs.push({
            kind: 'part-theme-attr',
            line,
            detail: `theme ${attrs.theme}`,
            fixable: true,
          })
        } else if (IMAGE_BLOCKS.has(blockName) && isNumber(attrs.id)) {
          image = true
          sameLineImage = true
          refs.push({ kind: 'image', line, detail: `image ${attrs.id}`, fixable: false })
        } else if (blockName === 'block' && attrs.ref !== undefined) {
          refs.push({
            kind: 'synced-pattern',
            line,
            detail: `pattern ${attrs.ref}`,
            fixable: false,
          })
        } else if (!SPECIFIC_BLOCKS.has(blockName)) {
          const key = isNumber(attrs.ref) ? 'ref' : isNumber(attrs.id) ? 'id' : null
          if (key) {
            refs.push({
              kind: 'numeric-ref',
              line,
              detail: `${key} ${attrs[key]}`,
              fixable: false,
            })
          }
        }

        if (!selfClosing) stack.push({ name: blockName, image })
        return ' '
      }
    )

    const insideImage = sameLineImage || stack.some((s) => s.image)
    for (const match of rest.matchAll(URL_RE)) {
      const url = match[0].replace(/[.,;:!?]+$/, '')
      if (url.includes('/wp-content/uploads/')) {
        if (!insideImage) refs.push({ kind: 'uploads-url', line, detail: url, fixable: false })
      } else if (ownUrl(url, base)) {
        refs.push({ kind: 'site-url', line, detail: url, fixable: true })
      }
    }
  })

  return refs
}
