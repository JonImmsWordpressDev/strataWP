/**
 * The Global Styles item and the font files of a bake: which font files are written, what
 * theme.json becomes, and what the manifest records for `styles`. Pure, like prepareBake.
 */

import { BakeError } from './errors'
import { stableStringify } from './hash'
import { cancelClear, queueClear, recordItem, setOpenFlags } from './manifest'
import type { BakeManifest } from './manifest'
import { danglingNote, dropUnbakedFamilies } from './fonts'
import type { FontPlan } from './fonts'
import { addFontFamilies, mergeGlobalStyles } from './merge-styles'
import type { FontFamilyEntry, MergeResult } from './merge-styles'
import type { SiteSnapshot } from './reader'
import { scanStyleReferences } from './references'
import type { Reference } from './references'
import { isPlainObject, stylesDbHash, stylesFileHash, userStyles } from './styles'
import type { UserStyles } from './styles'
import { bakeIntoTokens, EMPTY_TOKENS_REPORT } from './tokens'
import type { TokensBakeReport } from './tokens'
import type { FileWrite } from './write'
import type { TokenFile } from '../tokens'
import { parseThemeJson } from '../utils/theme-json-edit'

export type StylesResolution = 'bake' | 'clear' | 'skip'

export interface FontFlag {
  kind: 'font'
  slug: string
  detail: string
}

export interface StylesFontsInput {
  env: string
  /** The decision for the styles item; undefined when it has none or is in step. */
  resolution: StylesResolution | undefined
  snapshot: SiteSnapshot
  /** theme.json text after the template and part registrations; null when the theme has none. */
  themeJson: string | null
  manifest: BakeManifest
  fonts: { plan: FontPlan; bytes: Map<string, Buffer | Error> }
  /** Font files already in the theme, by relPath. */
  existingFonts: Map<string, Buffer>
  now: string
  /** The theme's design token files (tokens/*.json); empty or missing when it has none. */
  tokenFiles?: TokenFile[]
}

export interface StylesFontsResult {
  themeJson: string | null
  manifest: BakeManifest
  /** True when the manifest changed. */
  recorded: boolean
  fontWrites: FileWrite[]
  fonts: string[] // relPaths written
  fontFlags: FontFlag[]
  reported: MergeResult['reported']
  /** Set when the styles item was baked, cleared or skipped. */
  handled: StylesResolution | null
  /** URLs a styles bake wrote into theme.json: flagged, and kept as open flags until fixed. */
  flags: Reference[]
  refused: { key: string; reason: string } | null
  /** Preset changes written back to the token files that own them. */
  tokens: TokensBakeReport
}

const LOCAL_PREFIX = 'file:./'
export const NO_THEME_JSON_MESSAGE =
  'the theme has no theme.json, and bake never creates theme.json'
export const VERSION_MESSAGE = 'styles bake needs theme.json version 3'

/** Parses theme.json, turning a syntax error into a BakeError. */
function parse(text: string): Record<string, unknown> {
  try {
    return parseThemeJson(text)
  } catch (err) {
    throw new BakeError(err instanceof Error ? err.message : String(err))
  }
}

/**
 * The relPaths of the font files a family's faces point at. A family can be an entry kept as the
 * record or theme.json holds it, so `fontFace` may be missing and a `src` may be one string.
 */
function familyFiles(family: FontFamilyEntry): string[] {
  const faces: unknown[] = Array.isArray(family.fontFace) ? family.fontFace : []
  return faces.flatMap((face) => {
    const src = isPlainObject(face) ? face.src : undefined
    const srcs = Array.isArray(src) ? src : [src]
    return srcs
      .filter((s): s is string => typeof s === 'string' && s.startsWith(LOCAL_PREFIX))
      .map((s) => s.slice(LOCAL_PREFIX.length))
  })
}

/** The fontFamilies entries theme.json holds, by slug, whichever shape the list takes. */
function themeFamiliesBySlug(root: Record<string, unknown>): Map<string, string> {
  const out = new Map<string, string>()
  const settings = root.settings
  if (!isPlainObject(settings) || !isPlainObject(settings.typography)) return out
  const list = settings.typography.fontFamilies
  const entries = Array.isArray(list)
    ? list
    : isPlainObject(list)
      ? Object.values(list).flatMap((v) => (Array.isArray(v) ? v : []))
      : []
  for (const entry of entries) {
    if (isPlainObject(entry) && typeof entry.slug === 'string')
      out.set(entry.slug, stableStringify(entry))
  }
  return out
}

/**
 * Sorts out the font copies first: a copy whose bytes failed, or whose target already holds
 * different bytes, flags its family, and a flagged family is neither copied nor written. Then
 * the styles item, then the surviving families theme.json does not hold yet, then the manifest.
 */
export function prepareStylesAndFonts(input: StylesFontsInput): StylesFontsResult {
  const { env, resolution, snapshot, fonts, existingFonts, now } = input
  let themeJson = input.themeJson
  let manifest = input.manifest
  let recorded = false
  const fontFlags: FontFlag[] = fonts.plan.flags.map((f) => ({ kind: 'font', ...f }))
  let reported: MergeResult['reported'] = []
  let refused: StylesFontsResult['refused'] = null
  let handled: StylesResolution | null = null
  let flags: Reference[] = []

  // Font copies: which can be written, and which families they sink.
  const problems = new Map<string, string>() // relPath -> why it cannot be copied
  const bytesFor = new Map<string, Buffer>() // relPath -> bytes to write
  for (const copy of fonts.plan.copies) {
    const bytes = fonts.bytes.get(copy.relPath) ?? new Error('it was not fetched')
    if (bytes instanceof Error) {
      problems.set(copy.relPath, `could not copy ${copy.relPath}: ${bytes.message}`)
      continue
    }
    const existing = existingFonts.get(copy.relPath)
    if (existing && !existing.equals(bytes)) {
      problems.set(
        copy.relPath,
        `${copy.relPath} already exists in the theme with different bytes; it was not overwritten`
      )
      continue
    }
    if (!existing) bytesFor.set(copy.relPath, bytes)
  }
  const families: FontFamilyEntry[] = []
  const used = new Set(fonts.plan.used)
  for (const family of fonts.plan.families) {
    const failed = familyFiles(family)
      .map((rel) => problems.get(rel))
      .filter((p): p is string => p !== undefined)
    if (failed.length > 0) {
      if (used.has(family.slug)) failed.push(danglingNote(family.slug))
      fontFlags.push({ kind: 'font', slug: family.slug, detail: failed.join('; ') })
    } else families.push(family)
  }
  const written = new Set(families.flatMap(familyFiles))
  const fontWrites: FileWrite[] = []
  for (const copy of fonts.plan.copies) {
    const bytes = bytesFor.get(copy.relPath)
    if (bytes && written.has(copy.relPath))
      fontWrites.push({ relPath: copy.relPath, content: bytes })
  }

  // The styles item.
  let user: UserStyles | null = null
  if (resolution !== undefined) {
    user = snapshot.globalStyles ? userStyles(snapshot.globalStyles.content) : null
    if (!user) {
      refused = { key: 'styles', reason: 'styles is not in the site snapshot' }
    } else if (resolution === 'bake') {
      if (themeJson === null) refused = { key: 'styles', reason: NO_THEME_JSON_MESSAGE }
      else if (parse(themeJson).version !== 3) refused = { key: 'styles', reason: VERSION_MESSAGE }
      else {
        const merged = mergeGlobalStyles(
          themeJson,
          dropUnbakedFamilies(user, { ...fonts.plan, families })
        )
        themeJson = merged.themeJson
        reported = merged.reported
        handled = 'bake'
        flags = scanStyleReferences(
          user,
          snapshot.site.homeUrl,
          snapshot.globalStyles?.content ?? ''
        )
      }
    } else if (resolution === 'clear' && themeJson === null) {
      refused = {
        key: 'styles',
        reason: 'clearing would leave no copy (the theme has no theme.json)',
      }
    } else {
      handled = resolution
    }
  }

  // Families theme.json does not hold yet (a baked record carries the ones it defines).
  if (families.length > 0) {
    const entry = (f: FontFamilyEntry) => JSON.stringify(f)
    if (themeJson === null) {
      for (const f of families) {
        fontFlags.push({
          kind: 'font',
          slug: f.slug,
          detail: `theme.json not found: add this fontFamilies entry to theme.json: ${entry(f)}`,
        })
      }
    } else {
      const root = parse(themeJson)
      if (root.version !== 3) {
        for (const f of families) {
          fontFlags.push({
            kind: 'font',
            slug: f.slug,
            detail: `${VERSION_MESSAGE}: add this fontFamilies entry to theme.json: ${entry(f)}`,
          })
        }
      } else {
        const present = themeFamiliesBySlug(root)
        const missing = families.filter((f) => present.get(f.slug) !== stableStringify(f))
        if (missing.length > 0) themeJson = addFontFamilies(themeJson, missing)
      }
    }
  }

  // Preset lists the design tokens own: the change goes to the token files, and theme.json is
  // regenerated from them, so the next `stratawp tokens` keeps it.
  let tokens = EMPTY_TOKENS_REPORT
  if (input.themeJson !== null && themeJson !== null && input.tokenFiles?.length) {
    const out = bakeIntoTokens(input.themeJson, themeJson, input.tokenFiles)
    themeJson = out.themeJson
    tokens = out.report
  }

  // The manifest, hashed against the final theme.json.
  const fileHash = themeJson === null ? null : stylesFileHash(parse(themeJson))
  if (handled !== null && user) {
    const dbHash = stylesDbHash(user)
    manifest = recordItem(manifest, env, 'styles', {
      dbHash,
      fileHash,
      bakedAt: now,
      resolution: handled,
    })
    // A skip keeps the database copy, so it also cancels a clear an earlier bake queued.
    manifest =
      handled === 'skip'
        ? cancelClear(manifest, env, 'styles')
        : queueClear(manifest, env, 'styles', dbHash)
    if (handled === 'bake') manifest = setOpenFlags(manifest, env, 'styles', flags)
    recorded = true
  } else if (input.themeJson !== null && themeJson !== input.themeJson) {
    // Font families this bake added moved theme.json's settings. When the styles item was not
    // handled (in step, unresolved, or left out with --only) and its recorded file hash matched
    // theme.json before this bake, record the new hash so the edit is not read as a file change.
    const known = manifest.environments[env]?.items?.styles
    if (known && known.fileHash === stylesFileHash(parse(input.themeJson))) {
      manifest = recordItem(manifest, env, 'styles', { ...known, fileHash })
      recorded = true
    }
  }

  return {
    themeJson,
    manifest,
    recorded,
    fontWrites,
    fonts: fontWrites.map((w) => w.relPath),
    fontFlags,
    reported,
    handled,
    flags,
    refused,
    tokens,
  }
}
