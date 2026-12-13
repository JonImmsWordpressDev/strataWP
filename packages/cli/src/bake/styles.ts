import { BakeError } from './errors'
import { sha256, stableStringify } from './hash'

export interface UserStyles {
  settings?: object
  styles?: object
}

type Json = Record<string, unknown>

function isPlainObject(value: unknown): value is Json {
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
    if (isPlainObject(part) && Object.keys(part).length > 0) out[key] = part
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

/** True when every leaf of `user` equals the same path in `themeJson`. Arrays compare whole. */
export function stylesInStep(user: UserStyles, themeJson: object): boolean {
  return leafPaths(user)
    .filter((p) => p.length > 0)
    .every((p) => stableStringify(getAt(user, p)) === stableStringify(getAt(themeJson, p)))
}

export function stylesDbHash(user: UserStyles): string {
  return sha256(stableStringify(user))
}

/** Hash of `themeJson` picked at the leaf paths `user` sets; other keys are ignored. */
export function stylesFileHash(user: UserStyles, themeJson: object): string {
  const picked: Json = {}
  for (const p of leafPaths(user).filter((x) => x.length > 0)) {
    const value = getAt(themeJson, p)
    if (value === undefined) continue
    let cur = picked
    p.slice(0, -1).forEach((key) => {
      cur = (cur[key] = isPlainObject(cur[key]) ? cur[key] : {}) as Json
    })
    cur[p[p.length - 1]] = value
  }
  return sha256(stableStringify(picked))
}
