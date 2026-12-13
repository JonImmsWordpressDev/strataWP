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

  const version = (parsed as { version?: unknown } | null)?.version
  if (version !== 1) {
    throw new BakeError(
      `${MANIFEST_FILE} has version ${String(version)}, but this CLI reads version 1. Update @stratawp/cli.`
    )
  }
  return parsed as BakeManifest
}
