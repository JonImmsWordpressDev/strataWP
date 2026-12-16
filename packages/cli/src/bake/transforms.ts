import {
  BLOCK_COMMENT_RE,
  URL_RE,
  UPLOADS,
  cleanUrlMatch,
  collectStrings,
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
  /**
   * Synced patterns the theme holds after this bake, by wp_block ID: the namespaced pattern slug.
   * A `wp:block` ref to one of them becomes a `wp:pattern` block.
   */
  patterns?: Map<number, string>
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

/**
 * Markup outside block comments: own-site URLs only inside href, src and srcset values, and inside
 * `url(...)` in style values.
 */
function relativiseMarkup(text: string, site: Site): string {
  return text.replace(
    /(\b(href|src|srcset|style)\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi,
    (all, head: string, name: string, dq?: string, sq?: string) => {
      const value = dq ?? (sq as string)
      const next =
        name.toLowerCase() === 'style'
          ? value.replace(/url\([^)]*\)/gi, (u) => relativiseText(u, site))
          : relativiseText(value, site)
      if (next === value) return all
      return dq !== undefined ? `${head}"${next}"` : `${head}'${next}'`
    }
  )
}

/** URLs found in `text`, cleaned, with `&amp;` read as `&` so markup and JSON copies compare equal. */
function urlsIn(text: string): Set<string> {
  const out = new Set<string>()
  for (const m of text.matchAll(URL_RE)) out.add(cleanUrlMatch(m[0]).replace(/&amp;/g, '&'))
  return out
}

/** Own-site URLs in attribute strings that `relativiseText` makes root-relative. */
function ownUrlsIn(attrs: Attrs, site: Site): Set<string> {
  const strings: string[] = []
  collectStrings(attrs, strings)
  const out = new Set<string>()
  for (const url of urlsIn(strings.join('\n'))) {
    if (!url.includes(UPLOADS) && isOwnUrl(url, site)) out.add(url)
  }
  return out
}

/** Blocks whose content is shown as code or raw HTML: links in it are text, not markup to rewrite. */
const VERBATIM_BLOCKS = new Set(['code', 'preformatted', 'html'])
const isEmbed = (name: string): boolean => name === 'embed' || name.startsWith('core-embed/')
const KEPT_NOTE = 'left absolute so the block stays valid'

interface Kept {
  from: number // 1-based lines of the block, opener to closer
  to: number
  urls: Set<string>
}

/**
 * Stage 2: drops the template-part theme attribute and makes own-site URLs root-relative, block by
 * block. A block whose attribute URL would still appear absolute in its own HTML (text between its
 * opener and closer, nested blocks excluded) is left as it was, as is every embed, so the block's
 * attribute JSON and its HTML never disagree. Those blocks are returned in `kept`.
 */
function portableBlocks(content: string, site: Site): { content: string; kept: Kept[] } {
  const pieces: Array<{ orig: string; next: string }> = []
  interface Frame {
    name: string
    index: number // of the opener in `content`
    opener: number // piece index
    revertTo: string
    own: number[] // piece indexes of this block's own HTML
    urls: Set<string>
    embed: boolean
    verbatim: boolean
  }
  const stack: Frame[] = []
  const kept: Kept[] = []

  const close = (f: Frame, end: number): void => {
    if (f.urls.size === 0) return
    if (!f.embed) {
      const html = urlsIn(f.own.map((i) => pieces[i].next).join(''))
      if (![...f.urls].some((u) => html.has(u))) return
      pieces[f.opener].next = f.revertTo
      for (const i of f.own) pieces[i].next = pieces[i].orig
    }
    kept.push({ from: lineAt(content, f.index), to: lineAt(content, end), urls: f.urls })
  }

  const addText = (text: string): void => {
    if (text === '') return
    const verbatim = stack.some((f) => f.verbatim)
    pieces.push({ orig: text, next: verbatim ? text : relativiseMarkup(text, site) })
    stack.at(-1)?.own.push(pieces.length - 1)
  }

  let last = 0
  for (const c of parseComments(content)) {
    addText(content.slice(last, c.index))
    last = c.index + c.length
    const raw = content.slice(c.index, last)
    if (c.closing) {
      pieces.push({ orig: raw, next: raw })
      const at = stack.map((f) => f.name).lastIndexOf(c.name)
      if (at !== -1) for (const f of stack.splice(at).reverse()) close(f, last)
      continue
    }

    const embed = isEmbed(c.name)
    let next = raw
    let revertTo = raw
    let urls = new Set<string>()
    if (c.attrs) {
      const base = c.name === 'template-part' ? (dropKey(c.attrs, 'theme') ?? c.attrs) : c.attrs
      urls = ownUrlsIn(base, site)
      if (!embed) {
        if (base !== c.attrs) revertTo = opener(c.name, base, c.selfClosing)
        const rel = relativiseValue(base, site) as Attrs
        if (JSON.stringify(rel) !== JSON.stringify(c.attrs))
          next = opener(c.name, rel, c.selfClosing)
      }
    }
    pieces.push({ orig: raw, next })
    const frame: Frame = {
      name: c.name,
      index: c.index,
      opener: pieces.length - 1,
      revertTo,
      own: [],
      urls,
      embed,
      verbatim: embed || VERBATIM_BLOCKS.has(c.name),
    }
    if (c.selfClosing) close(frame, last)
    else stack.push(frame)
  }
  addText(content.slice(last))
  for (const f of stack.splice(0).reverse()) close(f, content.length)

  return { content: pieces.map((p) => p.next).join(''), kept }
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
  edit: (name: string, attrs: Attrs) => Attrs | null
): string {
  let out = ''
  let last = 0
  for (const c of parseComments(content)) {
    out += content.slice(last, c.index)
    last = c.index + c.length
    const raw = content.slice(c.index, last)
    const next = !c.closing && c.attrs ? edit(c.name, c.attrs) : null
    out += next ? opener(c.name, next, c.selfClosing) : raw
  }
  return out + content.slice(last)
}

function dropKey(attrs: Attrs, key: string): Attrs | null {
  if (!(key in attrs)) return null
  const { [key]: _removed, ...rest } = attrs
  return rest
}

function lineAt(content: string, index: number): number {
  return content.slice(0, index).split('\n').length
}

/**
 * Stage 0: each self-closing `wp:block` whose only attribute is a `ref` to a pattern in
 * `patterns` becomes `<!-- wp:pattern {"slug":"..."} /-->`. One comment replaces another on the
 * same line, so line numbers do not move. A ref with other attributes (pattern overrides) is
 * kept: a `wp:pattern` block cannot carry them.
 */
function patternRefs(content: string, patterns: Map<number, string> | undefined): string {
  if (!patterns || patterns.size === 0) return content
  let out = ''
  let last = 0
  for (const c of parseComments(content)) {
    if (c.closing || !c.selfClosing || (c.name !== 'block' && c.name !== 'core/block')) continue
    const keys = c.attrs ? Object.keys(c.attrs) : []
    const ref = c.attrs?.ref
    if (keys.length !== 1 || typeof ref !== 'number') continue
    const slug = patterns.get(ref)
    if (!slug) continue
    out += content.slice(last, c.index) + opener('pattern', { slug }, true)
    last = c.index + c.length
  }
  return out + content.slice(last)
}

export function makePortable(input: string, ctx: TransformContext): TransformResult {
  const site = parseSite(ctx.homeUrl)
  const content = patternRefs(input, ctx.patterns)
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
  const { content: result, kept } = portableBlocks(staged, site)

  // Whatever the scanner still finds is site-specific; its own menu refs are covered by menuFlags.
  // A URL a block kept absolute on purpose says so.
  const why = (r: Reference): string =>
    r.kind === 'site-url' &&
    kept.some(
      (k) => r.line >= k.from && r.line <= k.to && k.urls.has(r.detail.replace(/&amp;/g, '&'))
    )
      ? `${r.detail} (${KEPT_NOTE})`
      : r.detail
  const leftovers = scanReferences(result, ctx.homeUrl)
    .filter((r) => r.kind !== 'menu')
    .map((r): Reference => ({
      ...r,
      line: lineMap[r.line] ?? r.line,
      detail: why(r),
      fixable: false,
    }))
  return { content: result, inlinedMenus: inlined, flags: [...leftovers, ...menuFlags] }
}
