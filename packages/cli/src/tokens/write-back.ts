/**
 * Write theme.json preset changes back to the token files that own them, so a later
 * generation keeps them. Pure: callers read and write the files.
 */
import { removeValueAtPath, setValueAtPath } from '../utils/theme-json-edit'
import {
  DEFAULT_GRADIENT_ANGLE,
  parseTokenFiles,
  shadowCss,
  toKebabCase,
  WP_EXTENSION,
} from './dtcg'
import type { ShadowLayer, TokenFile, TokenSections } from './dtcg'
import { OWNED_PATHS } from './generate'
import { isOrderedObject, parseOrderedJson, toPlain } from './ordered-json'
import type { OrderedJson, OrderedObject } from './ordered-json'

type Section = keyof typeof OWNED_PATHS
type Entry = Record<string, unknown>

/** The top-level token group that owns each theme.json preset list. */
export const SECTION_GROUPS: Record<Section, string> = {
  palette: 'color',
  fontSizes: 'fontSize',
  fontFamilies: 'fontFamily',
  spacingSizes: 'spacing',
  gradients: 'gradient',
  shadows: 'shadow',
}

const VALUE_KEY: Record<Section, string> = {
  palette: 'color',
  fontSizes: 'size',
  fontFamilies: 'fontFamily',
  spacingSizes: 'size',
  gradients: 'gradient',
  shadows: 'shadow',
}

/** Preset keys a token can hold through `$extensions["org.wordpress"]`. */
const EXTENSION_KEYS: Partial<Record<Section, string>> = {
  fontSizes: 'fluid',
  fontFamilies: 'fontFace',
}

/**
 * A new preset slug from the site becomes a token key. Keys starting with `$` are DTCG's own,
 * `.` and braces are alias syntax, and the object prototype names are never safe keys.
 */
const TOKEN_NAME = /^[A-Za-z0-9_-]+$/
const RESERVED_NAMES = new Set(['__proto__', 'constructor', 'prototype'])

export interface WriteBackConflict {
  /** Dotted token path, such as color.primary. */
  path: string
  file: string
  reason: string
}

export interface WriteBackResult {
  /** Token files whose text changed, with the new text. */
  files: TokenFile[]
  /** Dotted token paths that were changed, added or removed. */
  changed: string[]
  /** Changes not written back, with the reason. Their theme.json value goes back to the token's. */
  conflicts: WriteBackConflict[]
  /** The theme.json preset lists the token files own (dotted theme.json paths). */
  owned: string[]
}

interface Located {
  file: string
  /** Key path inside the file, from the top-level group to the token. */
  keys: string[]
  node: OrderedObject
}

function isEntry(value: unknown): value is Entry {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function valueAt(root: unknown, path: readonly string[]): unknown {
  let node = root
  for (const key of path) node = isEntry(node) ? node[key] : undefined
  return node
}

/** A preset list as a flat array: theme.json holds a flat list or one keyed by origin. */
function flatList(value: unknown): Entry[] {
  const list = Array.isArray(value) ? value : isEntry(value) ? value.theme : undefined
  return Array.isArray(list) ? list.filter(isEntry) : []
}

function bySlug(list: Entry[]): Map<string, Entry> {
  const out = new Map<string, Entry>()
  for (const entry of list) if (typeof entry.slug === 'string') out.set(entry.slug, entry)
  return out
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function isToken(node: OrderedJson | undefined): node is OrderedObject {
  return isOrderedObject(node) && node.has('$value')
}

/** Every token of a group in every file, by slug (nested groups join with "-"). */
function locateTokens(files: TokenFile[], group: string): Map<string, Located> {
  const out = new Map<string, Located>()
  for (const file of files) {
    let root: OrderedJson
    try {
      root = parseOrderedJson(file.text)
    } catch {
      continue
    }
    const node = isOrderedObject(root) ? root.get(group) : undefined
    if (!isOrderedObject(node)) continue
    const walk = (current: OrderedObject, keys: string[]) => {
      for (const [key, child] of current) {
        if (key.startsWith('$')) continue
        if (isToken(child))
          out.set([...keys, key].join('-'), {
            file: file.path,
            keys: [group, ...keys, key],
            node: child,
          })
        else if (isOrderedObject(child)) walk(child, [...keys, key])
      }
    }
    walk(node, [])
  }
  return out
}

/** The file that holds a group: the first, in path order, that defines it. */
function groupFile(files: TokenFile[], group: string): string | undefined {
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    try {
      const root = parseOrderedJson(file.text)
      if (isOrderedObject(root) && isOrderedObject(root.get(group))) return file.path
    } catch {
      // A broken file is reported by the token reader.
    }
  }
  return undefined
}

function aliasTarget(value: OrderedJson | undefined): string | null {
  if (typeof value !== 'string') return null
  return /^\{([^{}]+)\}$/.exec(value.trim())?.[1] ?? null
}

/** True when some token's value is `{path}`. */
function isReferenced(files: TokenFile[], path: string): boolean {
  const needle = `{${path}}`
  return files.some((file) => file.text.includes(needle))
}

const DIMENSION = /^(-?\d*\.?\d+)([a-z%]+)$/i

export interface ParsedGradient {
  angle: string
  stops: Array<{ color: string; position: number }>
}

/** Split on commas (or whitespace) that are not inside parentheses. */
function splitTopLevel(text: string, separator: RegExp): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of text) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (depth === 0 && separator.test(char)) {
      parts.push(current)
      current = ''
    } else current += char
  }
  parts.push(current)
  return parts.map((p) => p.trim()).filter((p) => p !== '')
}

/**
 * Read a `linear-gradient(<angle>, <color> <n>%, ...)` value, the only shape a gradient token
 * generates. Every stop needs a percentage position. Null for anything else (radial, conic,
 * stops without positions), which write-back reports as a conflict.
 */
export function parseLinearGradient(value: string): ParsedGradient | null {
  const match = /^\s*linear-gradient\(([\s\S]*)\)\s*$/i.exec(value)
  if (!match) return null
  const args = splitTopLevel(match[1], /,/)
  let angle = DEFAULT_GRADIENT_ANGLE
  if (
    args[0] &&
    /^(-?\d*\.?\d+(deg|grad|rad|turn)|0|to(\s+(left|right|top|bottom)){1,2})$/i.test(args[0])
  ) {
    angle = args.shift() as string
  }
  if (args.length < 2) return null
  const stops: ParsedGradient['stops'] = []
  for (const arg of args) {
    const words = splitTopLevel(arg, /\s/)
    const position = /^(-?\d*\.?\d+)%$/.exec(words[words.length - 1] ?? '')
    if (words.length !== 2 || !position) return null
    stops.push({ color: words[0], position: Number((Number(position[1]) / 100).toFixed(6)) })
  }
  return { angle, stops }
}

const SHADOW_LENGTH = /^-?(\d*\.?\d+)([a-z]+)?$/i

/**
 * Read a box-shadow value into layers, the shape a shadow token generates:
 * `[inset] <x> <y> <blur> [<spread>] <color>` per layer. Null for anything else (no blur,
 * a color before the lengths, `none`), which write-back reports as a conflict. Writing the
 * layers back with `shadowCss()` gives the same value, so nothing changes on regeneration.
 */
export function parseBoxShadow(value: string): ShadowLayer[] | null {
  const layers: ShadowLayer[] = []
  for (const part of splitTopLevel(value, /,/)) {
    const words = splitTopLevel(part, /\s/)
    const inset = words[0]?.toLowerCase() === 'inset'
    if (inset) words.shift()
    const color = words.pop()
    if (!color || SHADOW_LENGTH.test(color) || words.length < 3 || words.length > 4) return null
    if (!words.every((w) => SHADOW_LENGTH.test(w))) return null
    const [offsetX, offsetY, blur, spread] = words
    layers.push({
      offsetX,
      offsetY,
      blur,
      ...(spread !== undefined ? { spread } : {}),
      color,
      ...(inset ? { inset: true } : {}),
    })
  }
  if (layers.length === 0) return null
  return shadowCss(layers) ===
    splitTopLevel(value, /,/)
      .map((p) => splitTopLevel(p, /\s/).join(' '))
      .join(', ')
    ? layers
    : null
}

/**
 * Write the preset changes between two theme.json roots back to the token files that own the
 * changed lists. Only slugs whose entry differs between `before` and `after` are written: a
 * changed entry updates its token (`$value`, or `org.wordpress.size` when the token uses it;
 * `$description` from the name; `fluid` and `fontFace` in `org.wordpress`), a new slug becomes
 * a token in the file that holds the group, and a removed slug's token is deleted. Each file
 * keeps its formatting and key order. An aliased value, or a removed token another token
 * refers to, is reported as a conflict instead of being overwritten.
 */
export function writeBackPresets(
  files: TokenFile[],
  before: unknown,
  after: unknown
): WriteBackResult {
  const { sections } = parseTokenFiles(files)
  const texts = new Map(files.map((f) => [f.path, f.text]))
  const changed: string[] = []
  const conflicts: WriteBackConflict[] = []
  const owned: string[] = []

  const edit = (file: string, keys: string[], value: unknown) => {
    texts.set(file, setValueAtPath(texts.get(file) ?? '{}', keys, value))
  }
  const remove = (file: string, keys: string[]) => {
    texts.set(file, removeValueAtPath(texts.get(file) ?? '{}', keys))
  }

  for (const section of Object.keys(OWNED_PATHS) as Section[]) {
    const presets = (sections as TokenSections)[section] as Entry[] | undefined
    if (!presets) continue
    const themePath = OWNED_PATHS[section]
    owned.push(themePath.join('.'))
    const was = bySlug(flatList(valueAt(before, themePath)))
    const now = bySlug(flatList(valueAt(after, themePath)))
    const group = SECTION_GROUPS[section]
    const tokens = locateTokens(files, group)
    const current = bySlug(presets)
    const valueKey = VALUE_KEY[section]
    const extensionKey = EXTENSION_KEYS[section]
    const colorTokens =
      section === 'gradients' || section === 'shadows' ? locateTokens(files, 'color') : undefined

    /** A `var(--wp--preset--color--x)` color as the alias of the color token with that slug. */
    const colorAlias = (color: string): string => {
      const preset = /^var\(--wp--preset--color--([a-z0-9-]+)\)$/.exec(color)?.[1]
      const alias = preset
        ? [...(colorTokens?.values() ?? [])].find(
            (t) => toKebabCase(t.keys.slice(1).join('-')) === preset
          )
        : undefined
      return alias ? `{${alias.keys.join('.')}}` : color
    }

    /** A shadow preset as a token value (one layer, or a list), or the reason it cannot be one. */
    const toShadow = (shadow: unknown, token?: Located, known?: unknown): unknown => {
      const parsed = typeof shadow === 'string' ? parseBoxShadow(shadow) : null
      if (!parsed) {
        return new Error(
          `only "[inset] <x> <y> <blur> [<spread>] <color>" layers can be written to a shadow token, not ${JSON.stringify(shadow)}`
        )
      }
      const previous = token ? token.node.get('$value') : undefined
      const previousLayers = Array.isArray(previous) ? previous : previous ? [previous] : []
      const old = typeof known === 'string' ? parseBoxShadow(known) : null
      const layers = parsed.map((layer, index) => {
        // An unchanged layer keeps its token value, aliases and dimension objects included.
        if (old?.[index] && same(old[index], layer) && previousLayers[index] !== undefined) {
          return toPlain(previousLayers[index] as OrderedJson)
        }
        return { ...layer, color: colorAlias(layer.color) }
      })
      return layers.length === 1 && !Array.isArray(previous) ? layers[0] : layers
    }

    /** A gradient preset as token stops, or the reason it cannot be one. */
    const toStops = (
      gradient: unknown,
      token?: Located,
      known?: unknown
    ): { angle: string; stops: unknown[] } | string => {
      const parsed = typeof gradient === 'string' ? parseLinearGradient(gradient) : null
      if (!parsed) {
        return `only linear-gradient(<angle>, <color> <n>%, ...) can be written to a gradient token, not ${JSON.stringify(gradient)}`
      }
      const previous = (token ? token.node.get('$value') : undefined) as OrderedJson | undefined
      const old = typeof known === 'string' ? parseLinearGradient(known) : null
      const stops = parsed.stops.map((stop, index) => {
        const was = old?.stops[index]
        // An unchanged stop keeps its token value, alias or not.
        if (Array.isArray(previous) && was && same(was, stop) && previous[index] !== undefined) {
          return toPlain(previous[index])
        }
        return { color: colorAlias(stop.color), position: stop.position }
      })
      return { angle: parsed.angle, stops }
    }

    for (const [slug, entry] of now) {
      if (same(was.get(slug), entry)) continue
      const token = tokens.get(slug)
      if (!token) {
        const file = groupFile(files, group)
        if (!file) continue
        if (!TOKEN_NAME.test(slug) || RESERVED_NAMES.has(slug)) {
          conflicts.push({
            path: `${group}.${slug}`,
            file,
            reason: `its slug ${JSON.stringify(slug)} is not a token name (letters, numbers, "-" and "_"); rename it on the site, or add the token by hand`,
          })
          continue
        }
        let created: Entry = { $value: entry[valueKey] }
        if (section === 'gradients') {
          const converted = toStops(entry[valueKey])
          if (typeof converted === 'string') {
            conflicts.push({ path: `${group}.${slug}`, file, reason: converted })
            continue
          }
          created = { $value: converted.stops }
          if (converted.angle !== DEFAULT_GRADIENT_ANGLE) {
            created.$extensions = { [WP_EXTENSION]: { angle: converted.angle } }
          }
        }
        if (section === 'shadows') {
          const converted = toShadow(entry[valueKey])
          if (converted instanceof Error) {
            conflicts.push({ path: `${group}.${slug}`, file, reason: converted.message })
            continue
          }
          created = { $value: converted }
        }
        if (typeof entry.name === 'string' && entry.name !== slug) created.$description = entry.name
        if (extensionKey && entry[extensionKey] !== undefined) {
          created.$extensions = { [WP_EXTENSION]: { [extensionKey]: entry[extensionKey] } }
        }
        edit(file, [group, slug], created)
        changed.push(`${group}.${slug}`)
        continue
      }

      const path = token.keys.join('.')
      const known = current.get(slug) ?? {}
      let touched = false
      if (typeof entry.name === 'string' && entry.name !== known.name) {
        edit(token.file, [...token.keys, '$description'], entry.name)
        touched = true
      }
      const value = entry[valueKey]
      if (value !== undefined && !same(value, known[valueKey])) {
        const ext = token.node.get('$extensions')
        const wp = isOrderedObject(ext) ? ext.get(WP_EXTENSION) : undefined
        const usesSize = isOrderedObject(wp) && wp.has('size')
        const target = aliasTarget(token.node.get('$value'))
        if (section === 'gradients' && !target) {
          const converted = toStops(value, token, known[valueKey])
          if (typeof converted === 'string') {
            conflicts.push({ path, file: token.file, reason: converted })
          } else {
            edit(token.file, [...token.keys, '$value'], converted.stops)
            const angleKeys = [...token.keys, '$extensions', WP_EXTENSION, 'angle']
            const hasAngle = isOrderedObject(wp) && wp.has('angle')
            if (
              hasAngle
                ? wp.get('angle') !== converted.angle
                : converted.angle !== DEFAULT_GRADIENT_ANGLE
            ) {
              edit(token.file, angleKeys, converted.angle)
            }
            touched = true
          }
        } else if (section === 'shadows' && !target) {
          const converted = toShadow(value, token, known[valueKey])
          if (converted instanceof Error) {
            conflicts.push({ path, file: token.file, reason: converted.message })
          } else {
            edit(token.file, [...token.keys, '$value'], converted)
            touched = true
          }
        } else if (valueKey === 'size' && usesSize) {
          edit(token.file, [...token.keys, '$extensions', WP_EXTENSION, 'size'], value)
          touched = true
        } else if (target) {
          conflicts.push({
            path,
            file: token.file,
            reason: `its value is an alias of {${target}}; change that token, or replace the alias with ${JSON.stringify(value)}`,
          })
        } else if (valueKey === 'size' && typeof value === 'string' && !DIMENSION.test(value)) {
          // Not a plain dimension (clamp(), var()): WordPress-only data goes in the extension.
          edit(token.file, [...token.keys, '$extensions', WP_EXTENSION, 'size'], value)
          touched = true
        } else if (valueKey === 'size' && isOrderedObject(token.node.get('$value'))) {
          const match = DIMENSION.exec(String(value))
          edit(token.file, [...token.keys, '$value'], {
            value: Number(match?.[1]),
            unit: match?.[2],
          })
          touched = true
        } else {
          edit(token.file, [...token.keys, '$value'], value)
          touched = true
        }
      }
      if (extensionKey && !same(entry[extensionKey], known[extensionKey])) {
        const keys = [...token.keys, '$extensions', WP_EXTENSION, extensionKey]
        if (entry[extensionKey] !== undefined) edit(token.file, keys, entry[extensionKey])
        else {
          // Drop the extension objects too when this key was all they held.
          const ext = token.node.get('$extensions')
          const wp = isOrderedObject(ext) ? ext.get(WP_EXTENSION) : undefined
          const onlyKey = isOrderedObject(wp) && wp.size === 1
          const onlyWp = onlyKey && isOrderedObject(ext) && ext.size === 1
          remove(token.file, onlyWp ? keys.slice(0, -2) : onlyKey ? keys.slice(0, -1) : keys)
        }
        touched = true
      }
      if (touched) changed.push(path)
    }

    for (const slug of was.keys()) {
      if (now.has(slug)) continue
      const token = tokens.get(slug)
      if (!token) continue
      const path = token.keys.join('.')
      if (isReferenced(files, path)) {
        conflicts.push({
          path,
          file: token.file,
          reason: 'it was removed on the site, but another token refers to it; remove it by hand',
        })
        continue
      }
      remove(token.file, token.keys)
      changed.push(path)
    }
  }

  const out = files
    .filter((f) => texts.get(f.path) !== f.text)
    .map((f) => ({ path: f.path, text: texts.get(f.path) as string }))
  return { files: out, changed, conflicts, owned }
}
