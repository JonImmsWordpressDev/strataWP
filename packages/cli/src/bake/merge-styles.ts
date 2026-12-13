import { BakeError } from './errors'
import { isPlainObject, isPresetList, mergePresetList, presetOrigins, upsertBySlug } from './styles'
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

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function requireVersion3(root: Json): void {
  if (root.version !== 3) throw new BakeError('styles bake needs theme.json version 3')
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
 * Merge one preset list (see `mergePresetList`). A `default` origin is reported, not merged.
 */
function mergePreset(
  current: unknown,
  record: Json,
  path: string,
  reported: MergeResult['reported']
): unknown {
  if ('default' in record) {
    reported.push({
      path: `${path}.default`,
      reason: 'theme.json cannot change WordPress default presets',
    })
  }
  return mergePresetList(current, record)
}

function mergeSettings(
  target: unknown,
  source: unknown,
  rel: string[],
  reported: MergeResult['reported']
): unknown {
  // A flat list is the custom origin (presetOrigins), as WordPress keys it.
  const origins = isPresetList(rel) ? presetOrigins(source) : null
  if (origins) return mergePreset(target, origins, ['settings', ...rel].join('.'), reported)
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
