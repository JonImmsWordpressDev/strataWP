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
  /**
   * References still site-specific after the transforms, plus menus that could not be inlined. All are
   * `fixable: false`, and every `line` is a 1-based line of the input (database) content.
   */
  flags: Reference[]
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
    return toRootRelative(url, site) + raw.slice(url.length)
  })
}

/** Markup outside block comments: own-site URLs only inside href, src and srcset values. */
function relativiseMarkup(text: string, site: Site): string {
  return text.replace(
    /(\b(?:href|src|srcset)\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi,
    (all, head: string, dq?: string, sq?: string) => {
      const value = dq ?? (sq as string)
      const next = relativiseText(value, site)
      if (next === value) return all
      return dq !== undefined ? `${head}"${next}"` : `${head}'${next}'`
    }
  )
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

  // Stage 1: inline menus. `lineMap` maps each staged line back to its input line.
  const comments = parseComments(content)
  const lineMap: number[] = []
  let outLine = 1
  let staged = ''
  const push = (text: string, inputLine: number, fixed: boolean): void => {
    const newlines = text.split('\n').length - 1
    for (let k = 0; k <= newlines; k++) {
      lineMap[outLine + k] ??= fixed ? inputLine : inputLine + k
    }
    outLine += newlines
    staged += text
  }
  const flag = (line: number, detail: string): void => {
    menuFlags.push({ kind: 'menu', line, detail, fixable: false })
  }

  let last = 0
  let skipUntil = 0 // comments starting before this index belong to a block left unchanged
  for (let i = 0; i < comments.length; i++) {
    const c = comments[i]
    if (c.index < skipUntil || c.index < last) continue
    if (c.closing || c.name !== 'navigation' || !c.attrs || typeof c.attrs.ref !== 'number')
      continue
    const ref = c.attrs.ref
    const line = lineAt(content, c.index)
    const menu = ctx.navigation.get(ref)
    if (!menu) {
      flag(line, `menu ${ref} not found on the site`)
      continue
    }
    if (menu.content.trim() === '') {
      flag(line, `menu ${ref} is empty on the site`)
      continue
    }

    let end = c.index + c.length
    if (!c.selfClosing) {
      let depth = 1
      let nested = false
      let closer: Comment | undefined
      for (const n of comments.slice(i + 1)) {
        if (n.name !== 'navigation') continue
        if (n.closing) depth--
        else {
          nested = true
          if (!n.selfClosing) depth++
        }
        if (depth === 0) {
          closer = n
          break
        }
      }
      if (nested || !closer) {
        flag(
          line,
          nested
            ? `menu ${ref} not inlined: nested navigation block`
            : `menu ${ref} not inlined: no closing navigation comment`
        )
        skipUntil = closer ? closer.index + closer.length : content.length
        continue
      }
      end = closer.index + closer.length
    }

    const { ref: _ref, ...attrs } = c.attrs
    const inner = rewriteOpeners(menu.content, (name, a) =>
      name === 'navigation-link' || name === 'navigation-submenu' ? dropKey(a, 'id') : null
    ).trim()
    push(content.slice(last, c.index), lineAt(content, last), false)
    push(`${opener('navigation', attrs, false)}\n${inner}\n<!-- /wp:navigation -->`, line, true)
    last = end
    if (!inlined.includes(ref)) inlined.push(ref)
  }
  push(content.slice(last), lineAt(content, last), false)

  // Stage 2: template-part theme attribute and own-site URLs, in markup and attribute strings.
  // Line counts do not change here.
  const result = rewriteOpeners(
    staged,
    (name, attrs) => {
      const base = name === 'template-part' ? (dropKey(attrs, 'theme') ?? attrs) : attrs
      const next = relativiseValue(base, site) as Attrs
      return JSON.stringify(next) === JSON.stringify(attrs) ? null : next
    },
    (segment) => relativiseMarkup(segment, site)
  )

  // Whatever the scanner still finds is site-specific; its own menu refs are covered by menuFlags.
  const leftovers = scanReferences(result, ctx.homeUrl)
    .filter((r) => r.kind !== 'menu')
    .map((r): Reference => ({ ...r, line: lineMap[r.line] ?? r.line, fixable: false }))
  return { content: result, inlinedMenus: inlined, flags: [...leftovers, ...menuFlags] }
}
