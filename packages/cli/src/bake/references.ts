import { withoutFontFamilies } from './styles'

export interface Reference {
  kind:
    | 'menu'
    | 'part-theme-attr'
    | 'site-url'
    | 'image'
    | 'uploads-url'
    | 'remote-url'
    | 'synced-pattern'
    | 'numeric-ref'
  line: number // 1-based line in the database content
  detail: string
  /** true for menu, part-theme-attr and a template's site-url; false = a flag */
  fixable: boolean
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

/** The 1-based line of `text` holding `url` (or its JSON form with escaped slashes), from `from` on. */
function lineOf(text: string[], url: string, from: number): number {
  const escaped = url.replace(/\//g, '\\/')
  for (let i = from; i < text.length; i++) {
    if (text[i].includes(url) || text[i].includes(escaped)) return i + 1
  }
  return from > 0 ? lineOf(text, url, 0) : 0
}

/**
 * URLs in the string values of a theme.json-shaped object (a Global Styles record, or theme.json's
 * `settings` and `styles`): background images, custom CSS `url()` and `@import`, any string URL.
 * They are flagged, never rewritten: uploads URLs, own-site URLs and remote URLs alike. Font
 * definitions are left out, because the font plan copies their sources into the theme. Each
 * reference's line is where its URL appears in `text` (the record or theme.json as stored), or 1.
 */
export function scanStyleReferences(value: unknown, homeUrl: string, text: string): Reference[] {
  const site = parseSite(homeUrl)
  const strings: string[] = []
  collectStrings(withoutFontFamilies(value), strings)
  const lines = text.split('\n')
  const next = new Map<string, number>() // url -> line index to search from
  const refs: Reference[] = []
  for (const value of strings) {
    for (const match of value.matchAll(URL_RE)) {
      const url = cleanUrlMatch(match[0])
      const kind: Reference['kind'] = url.includes(UPLOADS)
        ? 'uploads-url'
        : isOwnUrl(url, site)
          ? 'site-url'
          : 'remote-url'
      const line = lineOf(lines, url, next.get(url) ?? 0)
      if (line > 0) next.set(url, line)
      refs.push({ kind, line: line || 1, detail: url, fixable: false })
    }
  }
  return refs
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
