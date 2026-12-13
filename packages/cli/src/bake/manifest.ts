import fs from 'fs-extra'
import path from 'path'
import { BakeError } from './errors'

export const MANIFEST_FILE = '.stratawp-bake.json'

export interface ManifestItem {
  dbHash: string
  fileHash: string | null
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
      openFlags: Array<{ key: string; kind: string; line: number }>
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
