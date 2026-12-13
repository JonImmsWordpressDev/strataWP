import { BakeError } from './errors'
import { sha256, stableStringify } from './hash'

export interface UserStyles {
  settings?: object
  styles?: object
}

type Json = Record<string, unknown>

export function isPlainObject(value: unknown): value is Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * The customised part of a Global Styles record. Null when `settings` and `styles` are both
 * absent or empty, so an untouched record is neither listed nor counted as drift.
 */
export function userStyles(dbJson: string): UserStyles | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(dbJson)
  } catch {
    throw new BakeError('The Global Styles record is not valid JSON.')
  }
  if (!isPlainObject(parsed)) return null

  const out: UserStyles = {}
  for (const key of ['settings', 'styles'] as const) {
    const part = parsed[key]
    if (isPlainObject(part) && leafPaths(part).length > 0) out[key] = part
  }
  return out.settings || out.styles ? out : null
}

/** Leaf paths of a value. Arrays and scalars are leaves; empty objects have none. */
function leafPaths(value: unknown, prefix: string[] = []): string[][] {
  if (!isPlainObject(value)) return [prefix]
  return Object.keys(value).flatMap((key) => leafPaths(value[key], [...prefix, key]))
}

function getAt(root: unknown, p: string[]): unknown {
  let cur: unknown = root
  for (const key of p) {
    if (!isPlainObject(cur) || !(key in cur)) return undefined
    cur = cur[key]
  }
  return cur
}

export const PRESET_PATHS = [
  'color.palette',
  'color.gradients',
  'color.duotone',
  'typography.fontSizes',
  'typography.fontFamilies',
  'spacing.spacingSizes',
  'shadow.presets',
].map((p) => p.split('.'))

const ORIGINS = ['theme', 'custom', 'default']

/**
 * True when `rel`, a path inside `settings`, is a preset list: one of PRESET_PATHS at the top
 * level or under `blocks.<name>`. Shared by the in-step check and the theme.json merge.
 */
export function isPresetList(rel: string[]): boolean {
  const inner = rel[0] === 'blocks' ? rel.slice(2) : rel
  return PRESET_PATHS.some((pp) => pp.length === inner.length && pp.every((k, i) => k === inner[i]))
}

/**
 * The origin lists of a record's preset value. WordPress keys a flat user list as `custom`, so a
 * flat array becomes `{ custom: list }`; an object is already keyed by origin. Null otherwise.
 */
export function presetOrigins(value: unknown): Json | null {
  if (Array.isArray(value)) return { custom: value }
  return isPlainObject(value) ? value : null
}

/** Upsert entries by `slug`: a match is replaced in place, a new slug is appended. */
export function upsertBySlug(list: unknown[], entries: unknown[]): unknown[] {
  const out = [...list]
  for (const entry of entries) {
    const slug = isPlainObject(entry) ? entry.slug : undefined
    const index = out.findIndex((item) => isPlainObject(item) && item.slug === slug)
    if (index === -1) out.push(entry)
    else out[index] = entry
  }
  return out
}

/**
 * theme.json's preset list after a record's origin lists are merged into it. theme.json holds a
 * flat array, or an object with origin keys. The `theme` origin replaces the file's list whole
 * (WordPress merges origin lists by replacement) and `custom` is upserted by slug. `default` is
 * left out: theme.json cannot change WordPress default presets. Shared by the merge and the
 * in-step check, so a bake and the next plan agree.
 */
export function mergePresetList(current: unknown, origins: Json): unknown {
  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
  let result: unknown = current
  const themeList = origins.theme
  if (Array.isArray(themeList)) {
    if (isPlainObject(result)) result = { ...result, theme: clone(themeList) }
    else result = clone(themeList)
  }
  const customList = origins.custom
  if (Array.isArray(customList)) {
    if (isPlainObject(result)) {
      const existing = Array.isArray(result.theme) ? result.theme : []
      result = { ...result, theme: upsertBySlug(existing, clone(customList)) }
    } else {
      result = upsertBySlug(Array.isArray(result) ? result : [], clone(customList))
    }
  }
  return result
}

/**
 * The path of the preset list a leaf belongs to: the leaf itself when it is a flat list, or its
 * parent when the leaf is an origin key (`settings.color.palette.theme`). Preset lists also
 * exist under `settings.blocks.<name>`.
 */
function presetListOf(p: string[]): string[] | null {
  if (p[0] !== 'settings') return null
  if (isPresetList(p.slice(1))) return p
  if (p.length >= 4 && ORIGINS.includes(p[p.length - 1]) && isPresetList(p.slice(1, -1))) {
    return p.slice(0, -1)
  }
  return null
}

/**
 * True when theme.json already holds every leaf of `user`. Preset lists compare as the merge
 * writes them: theme.json is in step when merging the record's lists into it changes nothing
 * (`mergePresetList`). A `default` origin is a customisation theme.json cannot hold.
 */
export function stylesInStep(user: UserStyles, themeJson: object): boolean {
  const checked = new Set<string>()
  return leafPaths(user)
    .filter((p) => p.length > 0)
    .every((p) => {
      const list = presetListOf(p)
      if (list) {
        const key = JSON.stringify(list)
        if (checked.has(key)) return true
        checked.add(key)
        const origins = presetOrigins(getAt(user, list))
        if (!origins || 'default' in origins) return false
        const file = getAt(themeJson, list)
        return stableStringify(mergePresetList(file, origins)) === stableStringify(file)
      }
      return stableStringify(getAt(user, p)) === stableStringify(getAt(themeJson, p))
    })
}

/**
 * A deep copy of a theme.json-shaped object without its `fontFamilies` definitions (under
 * `settings.typography` and `settings.blocks.<name>.typography`), so a definition's own fontFace
 * "fontFamily" never counts as a use of that font.
 */
export function withoutFontFamilies(value: unknown): unknown {
  if (!isPlainObject(value)) return value
  const copy = JSON.parse(JSON.stringify(value)) as Json
  const strip = (settings: unknown): void => {
    if (isPlainObject(settings) && isPlainObject(settings.typography)) {
      delete settings.typography.fontFamilies
    }
  }
  const settings = copy.settings
  strip(settings)
  if (isPlainObject(settings) && isPlainObject(settings.blocks)) {
    for (const block of Object.values(settings.blocks)) strip(block)
  }
  return copy
}

/** Drops empty objects, recursively, so they never change a hash. */
function prune(value: unknown): unknown {
  if (Array.isArray(value)) return value
  if (!isPlainObject(value)) return value
  const out: Json = {}
  for (const key of Object.keys(value)) {
    const child = prune(value[key])
    if (isPlainObject(child) && Object.keys(child).length === 0) continue
    out[key] = child
  }
  return out
}

export function stylesDbHash(user: UserStyles): string {
  return sha256(stableStringify(prune(user)))
}

/**
 * Hash of the theme.json side: its `settings` and `styles`. It does not depend on which values
 * the admin has customised, so an ordinary database edit never moves it.
 */
export function stylesFileHash(themeJson: object): string {
  const { settings, styles } = themeJson as Json
  return sha256(stableStringify({ settings: settings ?? {}, styles: styles ?? {} }))
}
