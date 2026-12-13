import { BakeError } from './errors'
import type { UserStyles } from './styles'
import { parseThemeJson, setTopLevelValue } from '../utils/theme-json-edit'

export interface MergeResult {
  themeJson: string
  reported: Array<{ path: string; reason: string }>
}

export interface FontFamilyEntry {
  slug: string
  name: string
  fontFamily: string
  fontFace: Array<{ fontFamily: string; fontWeight: string; fontStyle: string; src: string[] }>
}

type Json = Record<string, unknown>

function isPlainObject(value: unknown): value is Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

const PRESET_PATHS = [
  'color.palette',
  'color.gradients',
  'color.duotone',
  'typography.fontSizes',
  'typography.fontFamilies',
  'spacing.spacingSizes',
  'shadow.presets',
]

/** True when `rel` (a path inside `settings`) is a preset list, top level or under `blocks.<name>`. */
function isPresetPath(rel: string[]): boolean {
  const inner = rel[0] === 'blocks' ? rel.slice(2) : rel
  return PRESET_PATHS.includes(inner.join('.'))
}

function requireVersion3(root: Json): void {
  if (root.version !== 3) throw new BakeError('styles bake needs theme.json version 3')
}

/** Upsert entries by `slug`: a match is replaced in place, a new slug is appended. */
function upsertBySlug(list: unknown[], entries: unknown[]): unknown[] {
  const out = [...list]
  for (const entry of entries) {
    const slug = isPlainObject(entry) ? entry.slug : undefined
    const index = out.findIndex((item) => isPlainObject(item) && item.slug === slug)
    if (index === -1) out.push(entry)
    else out[index] = entry
  }
  return out
}

/** Deep merge in which `source` wins: objects recurse, arrays and scalars are replaced. */
function deepMerge(target: unknown, source: unknown): unknown {
  if (!isPlainObject(target) || !isPlainObject(source)) return clone(source)
  const out: Json = { ...target }
  for (const key of Object.keys(source)) {
    out[key] = key in out ? deepMerge(out[key], source[key]) : clone(source[key])
  }
  return out
}

/**
 * Merge one preset list. The record holds one array per origin; theme.json holds a flat array,
 * or an object with origin keys. The `theme` origin replaces the file's list whole (WordPress
 * merges origin lists by replacement), `custom` is upserted by slug, `default` is reported.
 */
function mergePreset(
  current: unknown,
  record: Json,
  path: string,
  reported: MergeResult['reported']
): unknown {
  let result: unknown = current
  const themeList = record.theme
  if (Array.isArray(themeList)) {
    if (isPlainObject(result)) result = { ...result, theme: clone(themeList) }
    else result = clone(themeList)
  }
  const customList = record.custom
  if (Array.isArray(customList)) {
    if (isPlainObject(result)) {
      const existing = Array.isArray(result.theme) ? result.theme : []
      result = { ...result, theme: upsertBySlug(existing, clone(customList)) }
    } else {
      result = upsertBySlug(Array.isArray(result) ? result : [], clone(customList))
    }
  }
  if ('default' in record) {
    reported.push({
      path: `${path}.default`,
      reason: 'theme.json cannot change WordPress default presets',
    })
  }
  return result
}

function mergeSettings(
  target: unknown,
  source: unknown,
  rel: string[],
  reported: MergeResult['reported']
): unknown {
  if (isPresetPath(rel) && isPlainObject(source)) {
    return mergePreset(target, source, ['settings', ...rel].join('.'), reported)
  }
  if (!isPlainObject(source)) return clone(source)
  const out: Json = isPlainObject(target) ? { ...target } : {}
  for (const key of Object.keys(source)) {
    const merged = mergeSettings(out[key], source[key], [...rel, key], reported)
    if (merged !== undefined) out[key] = merged
  }
  return out
}

/** Write `value` as a top-level key only when it differs from what the file already holds. */
function writeIfChanged(text: string, key: string, before: unknown, after: unknown): string {
  if (JSON.stringify(before) === JSON.stringify(after)) return text
  return setTopLevelValue(text, key, after)
}

/**
 * Merge a site's Global Styles (`settings`, `styles`) into theme.json text. Only those two
 * top-level values are rewritten; the rest of the file keeps its exact bytes.
 *
 * @throws BakeError when theme.json is not version 3.
 */
export function mergeGlobalStyles(themeJson: string, user: UserStyles): MergeResult {
  const root = parseThemeJson(themeJson)
  requireVersion3(root)
  const reported: MergeResult['reported'] = []
  let text = themeJson

  if (user.settings) {
    const before = root.settings ?? {}
    const after = mergeSettings(before, user.settings, [], reported)
    text = writeIfChanged(text, 'settings', root.settings, after)
  }
  if (user.styles) {
    const after = deepMerge(root.styles ?? {}, user.styles)
    text = writeIfChanged(text, 'styles', root.styles, after)
  }
  return { themeJson: text, reported }
}

/**
 * Upsert font families by slug into `settings.typography.fontFamilies` (its `theme` key when
 * theme.json uses origins). Everything outside `settings` keeps its exact bytes.
 *
 * @throws BakeError when theme.json is not version 3.
 */
export function addFontFamilies(themeJson: string, families: FontFamilyEntry[]): string {
  const root = parseThemeJson(themeJson)
  requireVersion3(root)
  if (families.length === 0) return themeJson

  const settings: Json = isPlainObject(root.settings) ? clone(root.settings) : {}
  const typography: Json = isPlainObject(settings.typography) ? settings.typography : {}
  const current = typography.fontFamilies
  if (isPlainObject(current)) {
    const existing = Array.isArray(current.theme) ? current.theme : []
    typography.fontFamilies = { ...current, theme: upsertBySlug(existing, families) }
  } else {
    typography.fontFamilies = upsertBySlug(Array.isArray(current) ? current : [], families)
  }
  settings.typography = typography
  return setTopLevelValue(themeJson, 'settings', settings)
}
