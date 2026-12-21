import fs from 'fs-extra'
import path from 'path'
import { BakeError } from './errors'
import { stableStringify } from './hash'

export const MANIFEST_FILE = '.stratawp-bake.json'

export interface ManifestItem {
  dbHash: string
  fileHash: string | null
  /**
   * 2: a pattern's `fileHash` covers the whole file, header included. Missing: it covers only
   * the markup after the header (manifests written before the header joined the hash).
   */
  hashVersion?: 2
  bakedAt: string
  resolution: 'bake' | 'clear' | 'skip'
}

export interface BakeManifest {
  version: 1
  environments: Record<
    string,
    {
      items: Record<string, ManifestItem>
      menus: Record<string, { hash: string; inlinedInto: string[] }>
      pendingClear: Array<{ key: string; dbHash: string }>
      /** `line` is a database line at bake time. Entries written before `detail` existed lack it. */
      openFlags: Array<{ key: string; kind: string; line: number; detail?: string }>
    }
  >
}

/**
 * Reads the bake manifest from a theme directory. Returns null only when the file does not
 * exist; a malformed or unknown-version file throws, so it is never mistaken for a first contact.
 */
export async function readManifest(themeDir: string): Promise<BakeManifest | null> {
  const file = path.join(themeDir, MANIFEST_FILE)
  if (!(await fs.pathExists(file))) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(await fs.readFile(file, 'utf8'))
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new BakeError(`${MANIFEST_FILE} is not valid JSON (${detail}). Fix or remove it.`)
  }

  const bad = (problem: string) => new BakeError(`${MANIFEST_FILE} ${problem}. Fix or remove it.`)
  const isObject = (v: unknown): v is Record<string, unknown> =>
    v !== null && typeof v === 'object' && !Array.isArray(v)

  if (!isObject(parsed)) throw bad('is not a JSON object')
  if (parsed.version !== 1) {
    throw bad(
      parsed.version === undefined
        ? 'has no version, but this CLI reads version 1'
        : `has version ${String(parsed.version)}, but this CLI reads version 1`
    )
  }
  if (!isObject(parsed.environments)) throw bad('has no "environments" object')
  for (const [name, env] of Object.entries(parsed.environments)) {
    if (!isObject(env)) throw bad(`has an invalid environment "${name}"`)
    if (env.items !== undefined && !isObject(env.items)) {
      throw bad(`has an invalid "items" for environment "${name}"`)
    }
  }
  return parsed as unknown as BakeManifest
}

type EnvState = BakeManifest['environments'][string]

export function emptyManifest(): BakeManifest {
  return { version: 1, environments: {} }
}

/** Returns a copy of the manifest with `change` applied to a copy of one environment (created when missing). */
function updateEnv(m: BakeManifest, env: string, change: (e: EnvState) => EnvState): BakeManifest {
  const current = m.environments[env]
  const base: EnvState = {
    items: { ...current?.items },
    menus: { ...current?.menus },
    pendingClear: [...(current?.pendingClear ?? [])],
    openFlags: [...(current?.openFlags ?? [])],
  }
  return { ...m, environments: { ...m.environments, [env]: change(base) } }
}

export function recordItem(
  m: BakeManifest,
  env: string,
  key: string,
  item: ManifestItem
): BakeManifest {
  return updateEnv(m, env, (e) => ({ ...e, items: { ...e.items, [key]: { ...item } } }))
}

/** Queues a database copy for clearing. An existing entry for the key is replaced. */
export function queueClear(
  m: BakeManifest,
  env: string,
  key: string,
  dbHash: string
): BakeManifest {
  return updateEnv(m, env, (e) => ({
    ...e,
    pendingClear: [...e.pendingClear.filter((c) => c.key !== key), { key, dbHash }],
  }))
}

/** Removes a key's queued clear, if any: the user kept the database copy. */
export function cancelClear(m: BakeManifest, env: string, key: string): BakeManifest {
  return updateEnv(m, env, (e) => ({
    ...e,
    pendingClear: e.pendingClear.filter((c) => c.key !== key),
  }))
}

/**
 * Drops `keys` from one environment's pendingClear: the cleared keys, and the keys whose database
 * copy is gone. Items, menus and open flags are kept. An environment the manifest lacks is left out.
 */
export function clearedManifest(m: BakeManifest, env: string, keys: string[]): BakeManifest {
  if (!m.environments[env]) return m
  const drop = new Set(keys)
  return updateEnv(m, env, (e) => ({
    ...e,
    pendingClear: e.pendingClear.filter((c) => !drop.has(c.key)),
  }))
}

/** Records a menu's hash and adds `file` to its inlinedInto list without duplicates. */
export function recordMenu(
  m: BakeManifest,
  env: string,
  menuId: number,
  hash: string,
  file: string
): BakeManifest {
  return updateEnv(m, env, (e) => {
    const known = e.menus[String(menuId)]?.inlinedInto ?? []
    return {
      ...e,
      menus: {
        ...e.menus,
        [String(menuId)]: {
          hash,
          inlinedInto: known.includes(file) ? [...known] : [...known, file],
        },
      },
    }
  })
}

/** Replaces the open flags of one key. An empty list removes them. */
export function setOpenFlags(
  m: BakeManifest,
  env: string,
  key: string,
  flags: Array<{ kind: string; line: number; detail: string }>
): BakeManifest {
  return updateEnv(m, env, (e) => ({
    ...e,
    openFlags: [
      ...e.openFlags.filter((f) => f.key !== key),
      ...flags.map((f) => ({ key, kind: f.kind, line: f.line, detail: f.detail })),
    ],
  }))
}

/** Object keys sorted recursively, array order kept, 2-space indent, trailing newline. */
export function serializeManifest(m: BakeManifest): string {
  return `${JSON.stringify(JSON.parse(stableStringify(m)), null, 2)}\n`
}
