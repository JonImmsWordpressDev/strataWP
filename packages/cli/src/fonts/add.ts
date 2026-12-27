/**
 * `stratawp fonts:add`: download a Google Fonts family into assets/fonts, with its licence,
 * and add it to theme.json (or to the design tokens when the theme has them). Every download
 * happens before anything is written, so a failure leaves the theme as it was.
 */

import fs from 'fs-extra'
import path from 'node:path'
import { FONT_TOTAL_CAP, downloadFont } from '../bake/font-files'
import { bakeIntoTokens } from '../bake/tokens'
import { readTokenFiles } from '../tokens/files'
import {
  FONT_DIR,
  addFontFamily,
  css2Url,
  familySlug,
  familyStack,
  hasFontFamily,
  licenceCandidates,
  licenceFileName,
  metadataCategory,
  metadataUrl,
  parseGoogleCss,
  planFontFiles,
} from './google'
import type { FontRequest } from './google'

/** css2 sends woff2 only to browsers it knows support it. */
export const WOFF2_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const CSS_CAP = 1024 * 1024
const TIMEOUT_MS = 30_000
const DEFAULT_FALLBACK = 'sans-serif'

export interface FontsAddDeps {
  fetch?: typeof fetch
  totalCap?: number
}

export interface FontsAddResult {
  /** Theme-relative paths written. */
  written: string[]
  /** Theme-relative paths that already held the same bytes or text. */
  unchanged: string[]
  /** Licence URL used, or null when none was found. */
  licence: string | null
  /** The fallback taken from the family's google/fonts category, when one was. */
  categoryFallback: { fallback: string; category: string } | null
  warnings: string[]
}

/** The css2 stylesheet text, https only, no redirects. */
export async function fetchGoogleCss(url: string, fetchFn: typeof fetch): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetchFn(url, {
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
      headers: { 'User-Agent': WOFF2_USER_AGENT, Accept: 'text/css' },
    })
    if (!response.ok) {
      const hint =
        response.status === 400 ? ' Check the family name and that it has those weights.' : ''
      throw new Error(`Google Fonts answered HTTP ${response.status} for ${url}.${hint}`)
    }
    const text = await response.text()
    if (text.length > CSS_CAP) throw new Error('The Google Fonts stylesheet is too large.')
    return text
  } finally {
    clearTimeout(timer)
  }
}

interface PendingWrite {
  relPath: string
  content: string | Buffer
}

const sameContent = (a: Buffer, b: string | Buffer) =>
  a.equals(typeof b === 'string' ? Buffer.from(b, 'utf8') : b)

export async function addGoogleFont(
  themeDir: string,
  request: FontRequest,
  options: { fallback?: string; force?: boolean },
  deps: FontsAddDeps = {}
): Promise<FontsAddResult> {
  const fetchFn = deps.fetch ?? fetch
  const cap = deps.totalCap ?? FONT_TOTAL_CAP
  const themeJsonPath = path.join(themeDir, 'theme.json')
  if (!(await fs.pathExists(themeJsonPath))) {
    throw new Error(`No theme.json in ${themeDir}. Run this from a block theme directory.`)
  }
  const themeJson = await fs.readFile(themeJsonPath, 'utf8')
  const warnings: string[] = []

  const css = await fetchGoogleCss(css2Url(request), fetchFn)
  const planned = planFontFiles(request, parseGoogleCss(css))

  const pending: PendingWrite[] = []
  let total = 0
  const count = (bytes: Buffer) => {
    total += bytes.length
    if (total > cap) {
      throw new Error(`The downloads pass the ${cap / 1024 / 1024} MiB limit for one run.`)
    }
  }
  for (const file of planned) {
    const bytes = await downloadFont(file.url, { fetch: fetchFn })
    count(bytes)
    pending.push({ relPath: `${FONT_DIR}/${file.file}`, content: bytes })
  }

  let licence: string | null = null
  for (const url of licenceCandidates(request.family)) {
    let bytes: Buffer
    try {
      bytes = await downloadFont(url, { fetch: fetchFn })
    } catch {
      continue
    }
    count(bytes)
    pending.push({ relPath: `${FONT_DIR}/${licenceFileName(request.family)}`, content: bytes })
    licence = url
    break
  }
  if (!licence) {
    warnings.push(
      `No licence file was found for ${request.family} in the google/fonts repository ` +
        `(looked for OFL.txt, LICENSE.txt and UFL.txt). Add its licence to ${FONT_DIR}/ yourself.`
    )
  }

  // A family theme.json already lists keeps its stack, so only a new one needs a fallback.
  let fallback = options.fallback
  let categoryFallback: FontsAddResult['categoryFallback'] = null
  if (fallback === undefined && !hasFontFamily(themeJson, familySlug(request.family))) {
    let found: ReturnType<typeof metadataCategory> = {}
    if (licence) {
      try {
        const bytes = await downloadFont(metadataUrl(licence), { fetch: fetchFn })
        count(bytes)
        found = metadataCategory(bytes.toString('utf8'))
      } catch (error) {
        if (total > cap) throw error
      }
    }
    if (found.category && found.fallback) {
      fallback = found.fallback
      categoryFallback = { fallback: found.fallback, category: found.category }
    } else {
      warnings.push(
        `google/fonts could not tell which fallback suits ${request.family}, so it is ` +
          `${DEFAULT_FALLBACK}. If that is wrong, change its fontFamily in theme.json ` +
          '(or in its token, when the theme has tokens/).'
      )
    }
  }

  const after = addFontFamily(themeJson, {
    name: request.family,
    slug: familySlug(request.family),
    fontFamily: familyStack(request.family, fallback ?? DEFAULT_FALLBACK),
    fontFace: planned.map((p) => p.face),
  })
  let nextThemeJson = after
  const tokenFiles = readTokenFiles(themeDir)
  if (tokenFiles.length > 0 && after !== themeJson) {
    const { themeJson: generated, report } = bakeIntoTokens(themeJson, after, tokenFiles)
    if (report.error) throw new Error(report.error)
    if (report.conflicts.length > 0) {
      throw new Error(
        `The font family token cannot be written: ${report.conflicts
          .map((c) => `${c.file} ${c.path}: ${c.reason}`)
          .join('; ')}`
      )
    }
    for (const write of report.writes) pending.push(write)
    nextThemeJson = generated
  }
  pending.push({ relPath: 'theme.json', content: nextThemeJson })

  const written: string[] = []
  const unchanged: string[] = []
  const toWrite: PendingWrite[] = []
  for (const write of pending) {
    const abs = path.join(themeDir, write.relPath)
    const stat = await fs.lstat(abs).catch(() => null)
    if (stat && !stat.isFile()) {
      throw new Error(`${write.relPath} exists and is not a regular file; nothing was written.`)
    }
    if (stat) {
      const current = await fs.readFile(abs)
      if (sameContent(current, write.content)) {
        unchanged.push(write.relPath)
        continue
      }
      const generated = write.relPath === 'theme.json' || write.relPath.startsWith('tokens/')
      if (!generated && !options.force) {
        throw new Error(
          `${write.relPath} already exists with different content; nothing was written. ` +
            'Pass --force to replace it.'
        )
      }
    }
    toWrite.push(write)
  }
  for (const write of toWrite) {
    const abs = path.join(themeDir, write.relPath)
    await fs.ensureDir(path.dirname(abs))
    await fs.writeFile(abs, write.content)
    written.push(write.relPath)
  }
  return { written, unchanged, licence, categoryFallback, warnings }
}
