/**
 * Write theme.json preset changes back to the token files that own them, so a later
 * generation keeps them. Pure: callers read and write the files.
 */
import { removeValueAtPath, setValueAtPath } from '../utils/theme-json-edit'
import { parseTokenFiles, WP_EXTENSION } from './dtcg'
import type { TokenFile, TokenSections } from './dtcg'
import { OWNED_PATHS } from './generate'
import { isOrderedObject, parseOrderedJson } from './ordered-json'
import type { OrderedJson, OrderedObject } from './ordered-json'

type Section = keyof typeof OWNED_PATHS
type Entry = Record<string, unknown>

/** The top-level token group that owns each theme.json preset list. */
export const SECTION_GROUPS: Record<Section, string> = {
  palette: 'color',
  fontSizes: 'fontSize',
  fontFamilies: 'fontFamily',
  spacingSizes: 'spacing',
}

const VALUE_KEY: Record<Section, string> = {
  palette: 'color',
  fontSizes: 'size',
  fontFamilies: 'fontFamily',
  spacingSizes: 'size',
}

/** Preset keys a token can hold through `$extensions["org.wordpress"]`. */
const EXTENSION_KEYS: Partial<Record<Section, string>> = {
  fontSizes: 'fluid',
  fontFamilies: 'fontFace',
}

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

    for (const [slug, entry] of now) {
      if (same(was.get(slug), entry)) continue
      const token = tokens.get(slug)
      if (!token) {
        const file = groupFile(files, group)
        if (!file) continue
        const created: Entry = { $value: entry[valueKey] }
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
        if (valueKey === 'size' && usesSize) {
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
