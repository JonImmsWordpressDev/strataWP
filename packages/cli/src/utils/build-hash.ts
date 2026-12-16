import { createHash } from 'node:crypto'
import fs from 'fs-extra'
import path from 'node:path'

/**
 * The deploy manifest's build hash: the SHA-256 of the theme's Vite manifest
 * (`dist/.vite/manifest.json`), which changes whenever a built entry or chunk
 * changes. An empty string when the theme has no build.
 */
export async function computeBuildHash(themeDir: string): Promise<string> {
  const manifest = path.join(themeDir, 'dist', '.vite', 'manifest.json')
  if (!(await fs.pathExists(manifest))) return ''
  return createHash('sha256')
    .update(await fs.readFile(manifest))
    .digest('hex')
}
