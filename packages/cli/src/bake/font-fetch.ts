/**
 * Fetches the bytes of a font plan's copies: site files with one `wp eval` read, URL copies
 * with sequential https downloads. A failure becomes that copy's Error and never aborts the bake.
 */

import fs from 'fs-extra'
import path from 'path'
import { FONT_TOTAL_CAP, downloadFont, readSiteFontFiles, runLimitMessage } from './font-files'
import type { FontPlan } from './fonts'
import type { BakeEnvironment } from './environment'

export interface FontFetchDeps {
  readSiteFontFiles?: typeof readSiteFontFiles
  downloadFont?: typeof downloadFont
  totalCap?: number
}

const errorOf = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error))

/** Bytes (or an Error) per copy, keyed by relPath. Stops fetching once the run cap is reached. */
export async function fetchFontBytes(
  env: BakeEnvironment,
  plan: FontPlan,
  deps: FontFetchDeps = {}
): Promise<Map<string, Buffer | Error>> {
  const readFiles = deps.readSiteFontFiles ?? readSiteFontFiles
  const download = deps.downloadFont ?? downloadFont
  const cap = deps.totalCap ?? FONT_TOTAL_CAP
  const result = new Map<string, Buffer | Error>()

  const siteNames = [
    ...new Set(plan.copies.flatMap((c) => ('site' in c.from ? [c.from.site] : []))),
  ]
  let site = new Map<string, Buffer | Error>()
  let siteFailure: Error | null = null
  if (siteNames.length > 0) {
    try {
      // The site checks sizes against the same cap before it sends any bytes.
      site = await readFiles(env, siteNames, {}, cap)
    } catch (error) {
      siteFailure = errorOf(error)
    }
  }

  let total = 0
  let capped = false
  for (const copy of plan.copies) {
    let bytes: Buffer | Error
    if ('site' in copy.from) {
      bytes =
        siteFailure ??
        site.get(copy.from.site) ??
        new Error(`Font file "${copy.from.site}" was not read from "${env.name}".`)
    } else if (capped || total >= cap) {
      capped = true
      bytes = new Error(runLimitMessage(cap))
    } else {
      try {
        bytes = await download(copy.from.url)
      } catch (error) {
        bytes = errorOf(error)
      }
    }
    if (bytes instanceof Buffer) {
      if (capped || total + bytes.length > cap) {
        capped = true
        bytes = new Error(runLimitMessage(cap))
      } else {
        total += bytes.length
      }
    }
    result.set(copy.relPath, bytes)
  }
  return result
}

/** Bytes of the copies' targets that already exist as regular files in the theme. */
export async function readExistingFonts(
  themeDir: string,
  plan: FontPlan
): Promise<Map<string, Buffer>> {
  const existing = new Map<string, Buffer>()
  for (const copy of plan.copies) {
    const abs = path.join(themeDir, copy.relPath)
    const stat = await fs.lstat(abs).catch(() => null)
    // A symlink or folder is left for applyWrites to refuse.
    if (stat?.isFile()) existing.set(copy.relPath, await fs.readFile(abs))
  }
  return existing
}
