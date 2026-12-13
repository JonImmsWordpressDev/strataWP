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
 * If `p` is a leaf inside a preset list of a Global Styles record, which has one array per
 * origin (`settings.color.palette.theme`), the path of the list and the origin. Preset lists
 * also exist under `settings.blocks.<name>`.
 */
function presetOrigin(p: string[]): { list: string[]; origin: string } | null {
  if (p[0] !== 'settings' || p.length < 4) return null
  const origin = p[p.length - 1]
  if (!ORIGINS.includes(origin)) return null
  const list = p.slice(0, -1)
  return isPresetList(list.slice(1)) ? { list, origin } : null
}

/**
 * True when every leaf of `user` equals the same path in `themeJson`. Arrays compare whole.
 * Preset lists in a Global Styles record sit under origin keys while theme.json has a flat
 * array: the `theme` origin is compared with that array (or theme.json's own `theme` key),
 * and `custom` and `default` origins are customisations theme.json cannot hold.
 */
export function stylesInStep(user: UserStyles, themeJson: object): boolean {
  return leafPaths(user)
    .filter((p) => p.length > 0)
    .every((p) => {
      const preset = presetOrigin(p)
      if (preset) {
        if (preset.origin !== 'theme') return false
        const file = getAt(themeJson, preset.list)
        const fileList = isPlainObject(file) ? file.theme : file
        return stableStringify(getAt(user, p)) === stableStringify(fileList)
      }
      return stableStringify(getAt(user, p)) === stableStringify(getAt(themeJson, p))
    })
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
