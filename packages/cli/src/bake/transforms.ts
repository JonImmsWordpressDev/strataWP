import {
  BLOCK_COMMENT_RE,
  URL_RE,
  UPLOADS,
  cleanUrlMatch,
  isOwnUrl,
  parseSite,
  scanReferences,
  toRootRelative,
  type Reference,
  type Site,
} from './references'
import { serializeBlockAttributes } from './serialize'

export interface TransformContext {
  homeUrl: string
  navigation: Map<number, { content: string }>
}

export interface TransformResult {
  content: string
  inlinedMenus: number[] // menu post ids whose links were written inline
  flags: Reference[] // references still site-specific after the transforms (fixable: false), plus missing menus
}

type Attrs = Record<string, unknown>

interface Comment {
  index: number
  length: number
  closing: boolean
  name: string
  attrs: Attrs | null // null: no JSON, or malformed
  selfClosing: boolean
}

function parseComments(content: string): Comment[] {
  const out: Comment[] = []
  for (const m of content.matchAll(BLOCK_COMMENT_RE)) {
    const [, closing, name, json, selfClosing] = m
    let attrs: Attrs | null = null
    if (json) {
      try {
        const parsed: unknown = JSON.parse(json)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) attrs = parsed as Attrs
      } catch {
        attrs = null
      }
    }
    out.push({
      index: m.index as number,
      length: m[0].length,
      closing: Boolean(closing),
      name,
      attrs,
      selfClosing: Boolean(selfClosing),
    })
  }
  return out
}

function opener(name: string, attrs: Attrs, selfClosing: boolean): string {
  const json = Object.keys(attrs).length > 0 ? ` ${serializeBlockAttributes(attrs)}` : ''
  return `<!-- wp:${name}${json}${selfClosing ? ' /-->' : ' -->'}`
}

/** Own-site, non-uploads URLs in `text` made root-relative. */
function relativiseText(text: string, site: Site): string {
  return text.replace(URL_RE, (raw) => {
    const url = cleanUrlMatch(raw)
    if (url.includes(UPLOADS) || !isOwnUrl(url, site)) return raw
    return toRootRelative(url) + raw.slice(url.length)
  })
}

function relativiseValue(value: unknown, site: Site): unknown {
  if (typeof value === 'string') return relativiseText(value, site)
  if (Array.isArray(value)) return value.map((v) => relativiseValue(v, site))
  if (value && typeof value === 'object') {
    const out: Attrs = {}
    for (const [k, v] of Object.entries(value)) out[k] = relativiseValue(v, site)
    return out
  }
  return value
}

/** Rewrites opening comments through `edit` (returns new attrs, or null for no change). Other text is kept. */
function rewriteOpeners(
  content: string,
  edit: (name: string, attrs: Attrs) => Attrs | null,
  text: (segment: string) => string = (s) => s
): string {
  let out = ''
  let last = 0
  for (const c of parseComments(content)) {
    out += text(content.slice(last, c.index))
    last = c.index + c.length
    const raw = content.slice(c.index, last)
    const next = !c.closing && c.attrs ? edit(c.name, c.attrs) : null
    out += next ? opener(c.name, next, c.selfClosing) : raw
  }
  return out + text(content.slice(last))
}

function dropKey(attrs: Attrs, key: string): Attrs | null {
  if (!(key in attrs)) return null
  const { [key]: _removed, ...rest } = attrs
  return rest
}

function lineAt(content: string, index: number): number {
  return content.slice(0, index).split('\n').length
}

export function makePortable(content: string, ctx: TransformContext): TransformResult {
  const site = parseSite(ctx.homeUrl)
  const menuFlags: Reference[] = []
  const inlined: number[] = []

  // Stage 1: inline menus.
  const comments = parseComments(content)
  let staged = ''
  let last = 0
  for (let i = 0; i < comments.length; i++) {
    const c = comments[i]
    if (c.closing || c.name !== 'navigation' || !c.attrs || typeof c.attrs.ref !== 'number')
      continue
    if (c.index < last) continue
    const ref = c.attrs.ref
    const menu = ctx.navigation.get(ref)
    const line = lineAt(content, c.index)
    if (!menu) {
      menuFlags.push({
        kind: 'menu',
        line,
        detail: `menu ${ref} not found on the site`,
        fixable: false,
      })
      continue
    }

    let end = c.index + c.length
    if (!c.selfClosing) {
      const rest = comments.slice(i + 1)
      const stop = rest.find((n) => n.name === 'navigation')
      if (!stop || !stop.closing) {
        const detail = stop
          ? `menu ${ref} not inlined: nested navigation block`
          : `menu ${ref} not inlined: no closing navigation comment`
        menuFlags.push({ kind: 'menu', line, detail, fixable: false })
        continue
      }
      end = stop.index + stop.length
    }

    const { ref: _ref, ...attrs } = c.attrs
    const inner = rewriteOpeners(menu.content, (name, a) =>
      name === 'navigation-link' || name === 'navigation-submenu' ? dropKey(a, 'id') : null
    ).trim()
    staged += content.slice(last, c.index)
    staged += `${opener('navigation', attrs, false)}\n${inner}\n<!-- /wp:navigation -->`
    last = end
    if (!inlined.includes(ref)) inlined.push(ref)
  }
  staged += content.slice(last)

  // Stage 2: template-part theme attribute and own-site URLs, in markup and attribute strings.
  const result = rewriteOpeners(
    staged,
    (name, attrs) => {
      const base = name === 'template-part' ? (dropKey(attrs, 'theme') ?? attrs) : attrs
      const next = relativiseValue(base, site) as Attrs
      return JSON.stringify(next) === JSON.stringify(attrs) ? null : next
    },
    (segment) => relativiseText(segment, site)
  )

  const flags = [...scanReferences(result, ctx.homeUrl).filter((r) => !r.fixable), ...menuFlags]
  return { content: result, inlinedMenus: inlined, flags }
}
