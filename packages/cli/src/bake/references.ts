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

export const BLOCK_COMMENT_RE =
  /<!--\s+(\/)?wp:([a-z0-9-]+(?:\/[a-z0-9-]+)?)\s*(\{.*?\})?\s*(\/)?-->/g
// absolute, protocol-relative (//host/...) or root-relative uploads (/wp-content/uploads/...) URLs
export const URL_RE =
  /(?:[Hh][Tt][Tt][Pp][Ss]?:\/\/|(?<![\w:/.-])\/\/)[^\s"'<>)\\]+|(?<![\w:/.-])\/wp-content\/uploads\/[^\s"'<>)\\]*/g
const IMAGE_BLOCKS = new Set(['image', 'cover', 'media-text'])
const FILE_BLOCKS = new Set(['file', 'video', 'audio'])
const SPECIFIC_BLOCKS = new Set(['navigation', 'block', 'template-part', ...IMAGE_BLOCKS])
export const UPLOADS = '/wp-content/uploads/'

const isNumber = (value: unknown): value is number => typeof value === 'number'

export interface Site {
  host: string
  path: string
}

function splitUrl(url: string): { host: string; tail: string } | null {
  const m = /^(?:https?:)?\/\/([^/?#]*)(.*)$/i.exec(url)
  if (!m) return null
  const host = m[1].toLowerCase().replace(/:(80|443)$/, '')
  return { host, tail: m[2] }
}

export function parseSite(homeUrl: string): Site {
  const parts = splitUrl(homeUrl.replace(/\/+$/, ''))
  return parts ? { host: parts.host, path: parts.tail } : { host: '', path: '' }
}

export function isOwnUrl(url: string, site: Site): boolean {
  const parts = splitUrl(url)
  if (!parts || !site.host || parts.host !== site.host) return false
  if (!parts.tail.startsWith(site.path)) return false
  const next = parts.tail.charAt(site.path.length)
  return next === '' || next === '/' || next === '?' || next === '#'
}

/** The URL proper out of a `URL_RE` match: cut at an entity start, minus trailing punctuation. */
export function cleanUrlMatch(raw: string): string {
  return raw.split(/&(?:amp;)?(?:quot|#)/)[0].replace(/[.,;:!?]+$/, '')
}

/**
 * Root-relative form of an own-site URL: path, query and fragment kept, so a subdirectory home keeps
 * its path. The bare home URL becomes `/` (or `/<subdir>/`).
 */
export function toRootRelative(url: string, site: Site): string {
  const parts = splitUrl(url)
  if (!parts) return url
  const at = parts.tail.search(/[?#]/)
  const path = at === -1 ? parts.tail : parts.tail.slice(0, at)
  const rest = at === -1 ? '' : parts.tail.slice(at)
  if (path === '') return `/${rest}`
  return path === site.path ? `${path}/${rest}` : parts.tail
}

export function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out))
  else if (value && typeof value === 'object') {
    Object.values(value).forEach((v) => collectStrings(v, out))
  }
}

export function scanReferences(content: string, homeUrl: string): Reference[] {
  const site = parseSite(homeUrl)
  const refs: Reference[] = []
  // `attachment` marks a block whose own markup carries its attachment's uploads URL
  const stack: Array<{ name: string; attachment: boolean }> = []

  content.split('\n').forEach((text, index) => {
    const line = index + 1

    const scanUrls = (source: string, suppressUploads: boolean): void => {
      for (const match of source.matchAll(URL_RE)) {
        const url = cleanUrlMatch(match[0])
        if (url.includes(UPLOADS)) {
          if (!suppressUploads)
            refs.push({ kind: 'uploads-url', line, detail: url, fixable: false })
        } else if (isOwnUrl(url, site)) {
          refs.push({ kind: 'site-url', line, detail: url, fixable: true })
        }
      }
    }
    const scanOwn = (segment: string): void => {
      scanUrls(segment, stack.length > 0 && stack[stack.length - 1].attachment)
    }

    let last = 0
    for (const m of text.matchAll(BLOCK_COMMENT_RE)) {
      scanOwn(text.slice(last, m.index))
      last = (m.index as number) + m[0].length
      const [, closing, name, json, selfClosing] = m
      if (closing) {
        const at = stack.map((s) => s.name).lastIndexOf(name)
        if (at !== -1) stack.length = at
        continue
      }

      let attrs: Record<string, unknown> | null = {}
      if (json) {
        try {
          const parsed: unknown = JSON.parse(json)
          attrs =
            parsed && typeof parsed === 'object' && !Array.isArray(parsed)
              ? (parsed as Record<string, unknown>)
              : {}
        } catch {
          attrs = null // malformed: scan the raw comment text for URLs instead
        }
      }
      const a = attrs ?? {}

      let attachment = false
      const mediaId = isNumber(a.id) ? a.id : isNumber(a.mediaId) ? a.mediaId : undefined
      if (name === 'navigation' && isNumber(a.ref)) {
        refs.push({ kind: 'menu', line, detail: `menu ${a.ref}`, fixable: true })
      } else if (name === 'template-part' && typeof a.theme === 'string') {
        refs.push({ kind: 'part-theme-attr', line, detail: `theme ${a.theme}`, fixable: true })
      } else if (IMAGE_BLOCKS.has(name) && mediaId !== undefined) {
        attachment = true
        refs.push({ kind: 'image', line, detail: `image ${mediaId}`, fixable: false })
      } else if (name === 'block' && a.ref !== undefined) {
        refs.push({ kind: 'synced-pattern', line, detail: `pattern ${a.ref}`, fixable: false })
      } else if (!SPECIFIC_BLOCKS.has(name)) {
        const key = isNumber(a.ref) ? 'ref' : isNumber(a.id) ? 'id' : null
        if (key) {
          attachment = FILE_BLOCKS.has(name) && key === 'id'
          refs.push({ kind: 'numeric-ref', line, detail: `${key} ${a[key]}`, fixable: false })
        }
      }

      if (attrs) {
        const strings: string[] = []
        collectStrings(attrs, strings)
        scanUrls(strings.join('\n'), attachment)
      } else {
        scanUrls(m[0], false)
      }

      if (!selfClosing) stack.push({ name, attachment })
    }
    scanOwn(text.slice(last))
  })

  return refs
}
