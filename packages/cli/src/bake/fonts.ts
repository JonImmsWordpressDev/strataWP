/**
 * The font plan: which fonts a bake needs and where each font file goes. Pure: no file system
 * and no network. Later steps fetch the bytes and write the files.
 */

import { FONT_EXTENSIONS } from './font-files'
import type { FontFamilyEntry } from './merge-styles'
import type { SiteSnapshot } from './reader'
import { isPlainObject } from './styles'
import type { UserStyles } from './styles'

export interface FontCopy {
  relPath: string // 'assets/fonts/<file>'
  from: { site: string } | { url: string } // site basename, or an https URL
}

export interface FontPlan {
  families: FontFamilyEntry[] // entries to write, src already 'file:./assets/fonts/<file>'
  copies: FontCopy[] // deduplicated by relPath
  unused: string[] // slugs activated or installed but used nowhere
  flags: Array<{ slug: string; detail: string }>
  /** `file:./` srcs trusted as they are: theme.json's own, and record srcs whose file the theme has. */
  themeSources: string[]
  /** Slugs the theme's styles and templates use. */
  used: string[]
}

type Json = Record<string, unknown>

const FILE_PATTERN = /^[A-Za-z0-9._-]+$/
const LOCAL_PREFIX = 'file:./'
const FONT_DIR = 'assets/fonts/'
const THEME_FONT_SRC = /^file:\.\/assets\/fonts\/([A-Za-z0-9._-]+)$/

/** A src that points at a file directly inside the theme's assets/fonts folder. */
function isThemeFontSrc(src: string): boolean {
  const match = THEME_FONT_SRC.exec(src)
  return match !== null && match[1] !== '.' && match[1] !== '..'
}

/** Slugs used through `var:preset|font-family|x`, `var(--wp--preset--font-family--x)` or `"fontFamily":"x"`. */
export function fontSlugsIn(text: string): Set<string> {
  const slugs = new Set<string>()
  const patterns = [
    /var:preset\|font-family\|([A-Za-z0-9_-]+)/g,
    /var\(--wp--preset--font-family--([A-Za-z0-9_-]+)\)/g,
    /"fontFamily"\s*:\s*"([a-z0-9_-]+)"/g,
  ]
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) slugs.add(match[1])
  }
  return slugs
}

interface RecordFace {
  fontFamily: string | null
  fontWeight: string
  fontStyle: string
  srcs: string[]
}

interface RecordFamily {
  slug: string
  name: string
  fontFamily: string
  faces: RecordFace[]
  origin: string
  raw: Json // the entry as the record holds it
}

function asString(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value !== '') return value
  if (typeof value === 'number') return String(value)
  return fallback
}

function toFace(raw: unknown): RecordFace | null {
  if (!isPlainObject(raw)) return null
  const src = raw.src
  const srcs = Array.isArray(src)
    ? src.filter((s): s is string => typeof s === 'string')
    : typeof src === 'string'
      ? [src]
      : []
  return {
    fontFamily: typeof raw.fontFamily === 'string' ? raw.fontFamily : null,
    fontWeight: asString(raw.fontWeight, '400'),
    fontStyle: asString(raw.fontStyle, 'normal'),
    srcs,
  }
}

function toFamily(raw: unknown, origin: string): RecordFamily | null {
  if (!isPlainObject(raw) || typeof raw.slug !== 'string') return null
  const faces = Array.isArray(raw.fontFace)
    ? raw.fontFace.map(toFace).filter((f): f is RecordFace => f !== null)
    : []
  return {
    slug: raw.slug,
    name: asString(raw.name, raw.slug),
    fontFamily: asString(raw.fontFamily, raw.slug),
    faces,
    origin,
    raw: raw as Json,
  }
}

/**
 * The families under `typography.fontFamilies` of a settings object: origin keys, or a flat list,
 * which WordPress keys as `custom`.
 */
function familiesOf(settings: unknown): RecordFamily[] {
  if (!isPlainObject(settings) || !isPlainObject(settings.typography)) return []
  const list = settings.typography.fontFamilies
  const out: RecordFamily[] = []
  if (Array.isArray(list)) {
    for (const raw of list) {
      const family = toFamily(raw, 'custom')
      if (family) out.push(family)
    }
  } else if (isPlainObject(list)) {
    for (const origin of Object.keys(list)) {
      const entries = list[origin]
      if (!Array.isArray(entries)) continue
      for (const raw of entries) {
        const family = toFamily(raw, origin)
        if (family) out.push(family)
      }
    }
  }
  return out
}

/** The record's families at the top level of `settings` and under each `settings.blocks.<name>`. */
function recordFamiliesOf(settings: unknown): RecordFamily[] {
  const out = familiesOf(settings)
  if (isPlainObject(settings) && isPlainObject(settings.blocks)) {
    for (const block of Object.values(settings.blocks)) out.push(...familiesOf(block))
  }
  return out
}

function extensionOf(url: URL): string | null {
  const last = url.pathname.split('/').pop() ?? ''
  const dot = last.lastIndexOf('.')
  if (dot === -1) return null
  const ext = last.slice(dot + 1).toLowerCase()
  return (FONT_EXTENSIONS as readonly string[]).includes(ext) ? ext : null
}

interface Resolved {
  relPath: string
  from: FontCopy['from'] | null // null: the face already points at a theme file
  src: string
}

/** Resolve one src string to a file in the theme, or an explanation of why it cannot be. */
function resolveSrc(
  slug: string,
  weight: string,
  style: string,
  src: string,
  trusted: ReadonlySet<string>
): Resolved | { problem: string } {
  if (src.startsWith(LOCAL_PREFIX)) {
    if (isThemeFontSrc(src) || trusted.has(src)) return { relPath: '', from: null, src }
    return { problem: `src "${src}" is not a font file in this theme` }
  }
  let url: URL
  try {
    url = new URL(src)
  } catch {
    return { problem: `src "${src}" is not a URL this bake can copy` }
  }
  if (url.protocol !== 'https:') {
    return { problem: `src "${src}" is not an https URL` }
  }
  const ext = extensionOf(url)
  if (!ext) {
    return { problem: `src "${src}" is not a ${FONT_EXTENSIONS.join(', ')} file` }
  }
  const name = `${slug}-${weight}-${style}.${ext}`.replace(/\s+/g, '-')
  if (!FILE_PATTERN.test(name)) {
    return { problem: `src "${src}" would need the file name "${name}"` }
  }
  return { relPath: FONT_DIR + name, from: { url: src }, src: `${LOCAL_PREFIX}${FONT_DIR}${name}` }
}

function hasOnlyLocalSources(entry: unknown, trusted: ReadonlySet<string>): boolean {
  if (!isPlainObject(entry) || !Array.isArray(entry.fontFace)) return true
  return entry.fontFace.every((face) => {
    const f = toFace(face)
    return f !== null && f.srcs.every((src) => isThemeFontSrc(src) || trusted.has(src))
  })
}

function hasFaces(entry: unknown): boolean {
  return isPlainObject(entry) && Array.isArray(entry.fontFace) && entry.fontFace.length > 0
}

/** The theme.json family entries, whichever shape `fontFamilies` takes. */
function themeFamilies(themeJson: object | null): unknown[] {
  if (!isPlainObject(themeJson)) return []
  const list = (themeJson as Json).settings
  if (!isPlainObject(list) || !isPlainObject(list.typography)) return []
  const families = list.typography.fontFamilies
  if (Array.isArray(families)) return families
  if (isPlainObject(families))
    return Object.values(families).flatMap((v) => (Array.isArray(v) ? v : []))
  return []
}

function faceKey(weight: string, style: string): string {
  return `${weight}|${style}`
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** Every `file:./` src of a record's font families, any origin, top level and blocks. */
export function localFontSources(user: UserStyles | null): string[] {
  const out = new Set<string>()
  for (const family of recordFamiliesOf(user?.settings)) {
    for (const face of family.faces) {
      for (const src of face.srcs) if (src.startsWith(LOCAL_PREFIX)) out.add(src)
    }
  }
  return [...out]
}

/** The flag note for a used font that theme.json will not define. */
export function danglingNote(slug: string): string {
  return `the theme's styles or templates still reference var:preset|font-family|${slug}, which theme.json does not define until this font is fixed`
}

/** The site renders a custom family over a theme one with the same slug. */
const ORIGIN_RANK: Record<string, number> = { custom: 0, theme: 1 }

/**
 * The font plan. `user` is the Global Styles record when its styles are baked: every family it
 * defines is planned (theme-origin ones even when unused, because a theme-origin list replaces
 * theme.json's whole) or listed unused. `record` is the site's record when they are not: its
 * families only fill slugs that are used and theme.json does not define. `themeFiles` are
 * `file:./` srcs whose file the theme already has (checked by the caller).
 */
export function planFonts(input: {
  snapshotFonts: SiteSnapshot['fonts']
  user: UserStyles | null
  record?: UserStyles | null
  usedText: string[]
  themeJson: object | null
  themeFiles?: Iterable<string>
}): FontPlan {
  const used = fontSlugsIn(input.usedText.join('\n'))
  const library = new Map(input.snapshotFonts.map((f) => [f.slug, f]))
  const baking = input.user !== null
  const recordFamilies = recordFamiliesOf((input.user ?? input.record ?? null)?.settings)
    .filter((f) => f.origin === 'custom' || f.origin === 'theme')
    .sort((a, b) => ORIGIN_RANK[a.origin] - ORIGIN_RANK[b.origin])
  const record = new Map<string, RecordFamily>()
  for (const family of recordFamilies) if (!record.has(family.slug)) record.set(family.slug, family)
  const themeBySlug = new Map<string, unknown>()
  for (const entry of themeFamilies(input.themeJson)) {
    if (isPlainObject(entry) && typeof entry.slug === 'string') themeBySlug.set(entry.slug, entry)
  }

  const trusted = new Set<string>(input.themeFiles ?? [])
  for (const entry of themeBySlug.values()) {
    if (!isPlainObject(entry) || !Array.isArray(entry.fontFace)) continue
    for (const face of entry.fontFace) {
      for (const src of toFace(face)?.srcs ?? []) if (src.startsWith(LOCAL_PREFIX)) trusted.add(src)
    }
  }
  const plan: FontPlan = {
    families: [],
    copies: [],
    unused: [],
    flags: [],
    themeSources: [...trusted],
    used: [...used].sort(),
  }
  const copyFrom = new Map<string, string>() // relPath -> JSON of its source

  const candidates = new Set(library.keys())
  for (const slug of record.keys()) if (baking || used.has(slug)) candidates.add(slug)

  for (const slug of [...candidates].sort()) {
    const lib = library.get(slug)
    const rec = record.get(slug)
    const themeOwned = baking && rec?.origin === 'theme'
    if (!used.has(slug) && !themeOwned) {
      plan.unused.push(slug)
      continue
    }
    const inTheme = themeBySlug.get(slug)
    const recNeedsBake =
      rec?.faces.some((f) => f.srcs.some((s) => !isThemeFontSrc(s) && !trusted.has(s))) ?? false
    if (
      inTheme !== undefined &&
      hasOnlyLocalSources(inTheme, trusted) &&
      (hasFaces(inTheme) || !lib)
    ) {
      // theme.json already carries the slug, and a custom entry upserted over it would only drop
      // out again. A theme-origin list replaces theme.json's whole, so when its entry cannot be
      // written as it is, theme.json's entry takes its place.
      if (rec?.origin === 'theme' && recNeedsBake) {
        plan.families.push(clone(inTheme) as FontFamilyEntry)
      }
      continue
    }
    if (!lib && !recNeedsBake) {
      // Every source is already a theme file: the record's entry is written as it is.
      if (rec) plan.families.push(clone(rec.raw) as unknown as FontFamilyEntry)
      continue
    }

    const problems: string[] = []
    const copies: FontCopy[] = []
    const faces: FontFamilyEntry['fontFace'] = []
    const recByKey = new Map(rec?.faces.map((f) => [faceKey(f.fontWeight, f.fontStyle), f]))
    const libByKey = new Map(lib?.faces.map((f) => [faceKey(f.fontWeight, f.fontStyle), f]))
    const keys = [...new Set([...libByKey.keys(), ...recByKey.keys()])]

    for (const key of keys) {
      const libFace = libByKey.get(key)
      const recFace = recByKey.get(key)
      const weight = (libFace ?? recFace)!.fontWeight
      const style = (libFace ?? recFace)!.fontStyle
      let relPath: string | null = null
      let src: string | null = null
      let from: FontCopy['from'] | null = null

      if (libFace?.file) {
        if (FILE_PATTERN.test(libFace.file) && libFace.file !== '.' && libFace.file !== '..') {
          relPath = FONT_DIR + libFace.file
          from = { site: libFace.file }
          src = `${LOCAL_PREFIX}${relPath}`
        } else {
          problems.push(
            `file name "${libFace.file}" has characters outside A-Z, a-z, 0-9, ".", "_" and "-"`
          )
          continue
        }
      } else {
        const candidates = [libFace?.src, ...(recFace?.srcs ?? [])].filter(
          (s): s is string => typeof s === 'string' && s !== ''
        )
        if (candidates.length === 0) {
          problems.push(`face ${weight} ${style} has no src`)
          continue
        }
        let firstProblem: string | null = null
        for (const candidate of candidates) {
          const resolved = resolveSrc(slug, weight, style, candidate, trusted)
          if ('problem' in resolved) {
            firstProblem ??= resolved.problem
            continue
          }
          src = resolved.src
          relPath = resolved.relPath || null
          from = resolved.from
          break
        }
        if (src === null) {
          problems.push(firstProblem ?? `face ${weight} ${style} has no usable src`)
          continue
        }
      }
      if (relPath && from) copies.push({ relPath, from })
      faces.push({
        fontFamily: recFace?.fontFamily ?? rec?.name ?? lib?.name ?? slug,
        fontWeight: weight,
        fontStyle: style,
        src: [src],
      })
    }

    const own = new Map<string, string>()
    for (const copy of copies) {
      const origin = JSON.stringify(copy.from)
      const taken = copyFrom.get(copy.relPath) ?? own.get(copy.relPath)
      if (taken !== undefined && taken !== origin) {
        problems.push(`file name "${copy.relPath}" is already used by a different font file`)
      }
      own.set(copy.relPath, origin)
    }
    if (problems.length > 0) {
      const note = used.has(slug) ? `; ${danglingNote(slug)}` : ''
      plan.flags.push({ slug, detail: problems.join('; ') + note })
      continue
    }
    for (const copy of copies) {
      if (copyFrom.has(copy.relPath)) continue
      copyFrom.set(copy.relPath, JSON.stringify(copy.from))
      plan.copies.push(copy)
    }
    plan.families.push({
      slug,
      name: rec?.name ?? lib?.name ?? slug,
      fontFamily: rec?.fontFamily ?? lib?.fontFamily ?? slug,
      fontFace: faces,
    })
  }
  return plan
}

/**
 * A copy of `user` whose `fontFamilies` (every origin, or a flat list; at the top level of
 * `settings` and under each `settings.blocks.<name>`) drop families that are unused or could not
 * be baked, and carry the rewritten entries for those that are baked. Families the theme already
 * carries (only `file:./` sources, or no faces) stay as they are.
 */
export function dropUnbakedFamilies(user: UserStyles, plan: FontPlan): UserStyles {
  if (!isPlainObject(user.settings)) return user
  const baked = new Map(plan.families.map((f) => [f.slug, f]))
  const unused = new Set(plan.unused)
  const trusted = new Set(plan.themeSources)

  const rewrite = (entries: unknown[]): unknown[] => {
    const out: unknown[] = []
    for (const entry of entries) {
      const slug = isPlainObject(entry) && typeof entry.slug === 'string' ? entry.slug : null
      const bakedEntry = slug === null ? undefined : baked.get(slug)
      if (bakedEntry) out.push(JSON.parse(JSON.stringify(bakedEntry)))
      else if (slug !== null && unused.has(slug)) continue
      else if (hasOnlyLocalSources(entry, trusted)) out.push(JSON.parse(JSON.stringify(entry)))
    }
    return out
  }

  /** Rewrites the fontFamilies of one settings-shaped object in place. */
  const rewriteIn = (settings: unknown): void => {
    if (!isPlainObject(settings) || !isPlainObject(settings.typography)) return
    const list = settings.typography.fontFamilies
    if (Array.isArray(list)) settings.typography.fontFamilies = rewrite(list)
    else if (isPlainObject(list)) {
      for (const origin of Object.keys(list)) {
        const entries = list[origin]
        if (Array.isArray(entries)) list[origin] = rewrite(entries)
      }
    }
  }

  const copy = JSON.parse(JSON.stringify(user)) as UserStyles
  const settings = copy.settings as Json
  rewriteIn(settings)
  if (isPlainObject(settings.blocks)) {
    for (const block of Object.values(settings.blocks)) rewriteIn(block)
  }
  return copy
}
