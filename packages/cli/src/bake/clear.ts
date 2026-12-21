/**
 * Check-then-clear for the database copies bake queued in `pendingClear`. The check is pure
 * TypeScript against a fresh snapshot and plan; the clear runs the PHP from clear-script, which
 * checks each post again before it trashes or resets it.
 */

import fs from 'fs-extra'
import path from 'path'
import {
  buildClearCode,
  CLEAR_END_MARKER,
  CLEAR_START_MARKER,
  type ClearCandidate,
} from './clear-script'
import type { BakeEnvironment } from './environment'
import { BakeError } from './errors'
import { readExistingFonts } from './font-fetch'
import {
  existingThemeFontSources,
  fontPlanFor,
  themeBlockFiles,
  themeJsonObject,
} from './font-needs'
import { normalise, sha256 } from './hash'
import { themeFileHash } from './patterns'
import type { FileKind } from './types'
import type { BakeManifest } from './manifest'
import { carriesMenuRef } from './plan'
import type { BakePlan } from './plan'
import { prepareStylesAndFonts } from './prepare-styles'
import type { SiteSnapshot } from './reader'
import { stylesDbHash, userStyles } from './styles'
import { runWpEval } from './wp-exec'
import type { WpEvalDeps } from './wp-exec'
import { themeFilePath } from './write'

export interface ClearCheck {
  ready: ClearCandidate[]
  skipped: Array<{ key: string; reason: string }>
  /** Keys with no database copy any more: drop them from pendingClear with the cleared ones. */
  gone: string[]
}

export interface ClearResult {
  cleared: Array<{ key: string; postId: number; action: 'trashed' | 'reset' }>
  failed: Array<{ key: string; reason: string }>
}

export interface CheckPendingClearsInput {
  environment: string
  themeDir: string
  snapshot: SiteSnapshot
  manifest: BakeManifest
  plan: BakePlan
}

export const SKIP_NOT_ON_SITE = 'not on the site'
export const SKIP_EDITED = 'edited on the site since the bake'
export const SKIP_NO_FILE = 'no theme file'
export const SKIP_FILE_CHANGED =
  'the theme file changed since the bake; run stratawp bake again before clearing'
export const SKIP_OTHER_THEME = 'other theme'
export const SKIP_UNKNOWN_KEY = 'not a key bake can clear'
export const skipMenuRefresh = (id: number): string =>
  `menu ${id} was edited after it was inlined; run stratawp bake to refresh it first`
export const skipMenuStale = (id: number): string =>
  `menu ${id} was edited after it was inlined and the file has changed since the bake; resolve it with stratawp bake first`
export const SKIP_STYLES_INCOMPLETE =
  "the theme.json doesn't hold everything in the site's Global Styles yet; run stratawp bake to finish it"
export const skipStylesReported = (paths: string[]): string =>
  `the site's Global Styles change ${paths.join(', ')}, which theme.json cannot hold; ` +
  'resetting would lose them (remove them in the Site Editor if they are no longer wanted, then run stratawp bake)'

export const skipPatternUsed = (uses: string[]): string =>
  `still used by ${uses.join(', ')}; trashing the synced pattern would break ${uses.length === 1 ? 'that use' : 'those uses'} ` +
  '(replace them with the theme pattern, or keep the synced pattern with stratawp bake and skip)'

type Target =
  { kind: FileKind; slug: string; file: string } | { kind: 'styles'; file: 'theme.json' }

/** The item and theme file of a pendingClear key, or null for a key bake never queues. */
function targetOf(key: string): Target | null {
  if (key === 'styles') return { kind: 'styles', file: 'theme.json' }
  const m = /^(template|part|pattern):(.+)$/.exec(key)
  if (!m) return null
  const kind = m[1] as FileKind
  try {
    return { kind, slug: m[2], file: themeFilePath(kind, m[2]) }
  } catch {
    return null // a manifest key is untrusted: an unsafe slug is never cleared
  }
}

/**
 * Sorts this environment's pendingClear into the candidates safe to clear now, the ones to skip
 * (with the reason) and the ones already gone from the site. Reads only the theme folder.
 */
export async function checkPendingClears(input: CheckPendingClearsInput): Promise<ClearCheck> {
  const { environment, themeDir, snapshot, manifest, plan } = input
  const result: ClearCheck = { ready: [], skipped: [], gone: [] }
  const seen = new Set<string>()
  for (const entry of manifest.environments[environment]?.pendingClear ?? []) {
    const { key } = entry
    if (seen.has(key)) continue
    seen.add(key)
    const skip = (reason: string) => result.skipped.push({ key, reason })

    // The snapshot was read for the theme in the plan; anything else is not this theme's copy.
    if (snapshot.theme !== plan.theme) {
      skip(SKIP_OTHER_THEME)
      continue
    }
    const target = targetOf(key)
    if (!target) {
      skip(SKIP_UNKNOWN_KEY)
      continue
    }

    let candidate: ClearCandidate
    let dbHash: string | null = null
    if (target.kind === 'styles') {
      const record = snapshot.globalStyles
      const user = record ? userStyles(record.content) : null
      // An empty (already reset) record has nothing left to clear.
      if (record && user) dbHash = stylesDbHash(user)
      candidate = {
        key,
        type: 'wp_global_styles',
        slug: null,
        modifiedGmt: record?.modifiedGmt ?? '',
        // The raw content: the PHP hashes post_content as it is.
        contentHash: record ? sha256(record.content) : '',
        title: 'Global Styles',
      }
    } else if (target.kind === 'pattern') {
      const site = snapshot.syncedPatterns.find((p) => p.slug === target.slug)
      if (site) dbHash = sha256(normalise(site.content))
      candidate = {
        key,
        type: 'wp_block',
        slug: target.slug,
        modifiedGmt: site?.modifiedGmt ?? '',
        contentHash: site ? sha256(site.content) : '',
        title: site?.title || target.slug,
      }
    } else {
      const type = target.kind === 'template' ? 'wp_template' : 'wp_template_part'
      const site = snapshot.templates.find((t) => t.type === type && t.slug === target.slug)
      if (site) dbHash = sha256(normalise(site.content))
      candidate = {
        key,
        type,
        slug: target.slug,
        modifiedGmt: site?.modifiedGmt ?? '',
        contentHash: site ? sha256(site.content) : '',
        title: site?.title || target.slug,
      }
    }

    if (dbHash === null) {
      skip(SKIP_NOT_ON_SITE)
      result.gone.push(key)
      continue
    }
    if (dbHash !== entry.dbHash) {
      skip(SKIP_EDITED)
      continue
    }
    const item = plan.items.find((i) => i.key === key)
    const refresh = item?.refreshMenus
    if (refresh && refresh.length > 0) {
      skip(skipMenuRefresh(refresh[0]))
      continue
    }
    // Clearing a file whose inlined menu was edited since would make the stale links permanent,
    // whatever the item's status. bake:plan keeps listing the menu while the key is queued.
    const stale = item
      ? plan.openMenus.find(
          (m) => m.inlinedInto.includes(target.file) && carriesMenuRef(item, m.id)
        )
      : undefined
    if (stale) {
      skip(skipMenuStale(stale.id))
      continue
    }
    const filePath = path.join(themeDir, target.file)
    if (!(await fs.pathExists(filePath))) {
      skip(SKIP_NO_FILE)
      continue
    }
    // A template or part file changed since the bake may no longer hold what the database copy
    // holds (a revert, a merge that took the other side), so clearing could lose the site's edit.
    // Hashed the way bake recorded it. A manifest without a file hash for the key is not checked.
    // Global Styles are checked below against what theme.json holds instead: a theme.json edit
    // that keeps the record's values (a new palette colour) puts nothing at risk.
    const recorded = manifest.environments[environment]?.items?.[key]
    if (
      target.kind !== 'styles' &&
      recorded &&
      typeof recorded.fileHash === 'string' &&
      themeFileHash(target, await fs.readFile(filePath, 'utf8'), recorded) !== recorded.fileHash
    ) {
      skip(SKIP_FILE_CHANGED)
      continue
    }
    if (
      target.kind === 'styles' &&
      manifest.environments[environment]?.items?.styles?.resolution !== 'clear'
    ) {
      const incomplete = await stylesIncomplete(environment, themeDir, snapshot, manifest, plan)
      if (incomplete) {
        skip(incomplete)
        continue
      }
    }
    result.ready.push(candidate)
  }
  return usedPatternsHeldBack(result, snapshot)
}

/**
 * Moves each ready synced pattern that something on the site still uses back to `skipped`. The
 * only uses that do not hold it back are this theme's templates and parts that clear in the same
 * run (the clear script trashes those first). The PHP checks the uses again before it trashes.
 */
function usedPatternsHeldBack(result: ClearCheck, snapshot: SiteSnapshot): ClearCheck {
  const clearing = new Set(result.ready.map((c) => c.key))
  const ready: ClearCandidate[] = []
  const skipped = [...result.skipped]
  for (const c of result.ready) {
    const pattern = c.type === 'wp_block' && snapshot.syncedPatterns.find((p) => p.slug === c.slug)
    const uses = pattern
      ? pattern.usedBy.filter((u) => {
          const kind =
            u.type === 'wp_template' ? 'template' : u.type === 'wp_template_part' ? 'part' : null
          return !(u.ownTheme && kind && clearing.has(`${kind}:${u.slug}`))
        })
      : []
    if (uses.length === 0) {
      ready.push(c)
      continue
    }
    const named = uses.map((u) => {
      const kind =
        u.type === 'wp_template' ? 'template' : u.type === 'wp_template_part' ? 'part' : null
      return u.ownTheme && kind ? `${kind}:${u.slug} (its database copy)` : `${u.type} ${u.id}`
    })
    skipped.push({ key: c.key, reason: skipPatternUsed(named) })
  }
  return { ...result, ready, skipped }
}

/**
 * Why resetting Global Styles would lose something theme.json does not hold yet, or null when it
 * would not: a styles bake run now (the same merge and font steps bake uses, with the theme's
 * font files as the bytes) would still change theme.json, copy a font, flag a font or report a
 * part of the record theme.json cannot hold. Not checked when the styles item was resolved
 * `clear` (the user chose theme.json over the record).
 */
async function stylesIncomplete(
  environment: string,
  themeDir: string,
  snapshot: SiteSnapshot,
  manifest: BakeManifest,
  plan: BakePlan
): Promise<string | null> {
  const themeJson = await fs.readFile(path.join(themeDir, 'theme.json'), 'utf8')
  const fontPlan = fontPlanFor({
    items: plan.items,
    isBaked: (item) => item.kind === 'styles',
    snapshot,
    files: await themeBlockFiles(themeDir),
    themeJson: themeJsonObject(themeJson),
    themeFiles: await existingThemeFontSources(themeDir, snapshot),
  })
  const existingFonts = await readExistingFonts(themeDir, fontPlan)
  let bake: ReturnType<typeof prepareStylesAndFonts>
  try {
    bake = prepareStylesAndFonts({
      env: environment,
      resolution: 'bake',
      snapshot,
      themeJson,
      manifest,
      // A copy whose file the theme lacks gets no bytes, so it is flagged as not copied.
      fonts: { plan: fontPlan, bytes: new Map<string, Buffer | Error>(existingFonts) },
      existingFonts,
      now: '',
    })
  } catch {
    return SKIP_STYLES_INCOMPLETE // theme.json does not parse
  }
  if (bake.reported.length > 0) return skipStylesReported(bake.reported.map((r) => r.path))
  if (bake.refused) return SKIP_STYLES_INCOMPLETE
  const fonts = [...new Set(bake.fontFlags.map((f) => f.slug))]
  if (fonts.length > 0) return `${SKIP_STYLES_INCOMPLETE} (font ${fonts.join(', ')})`
  if (bake.fontWrites.length > 0 || bake.themeJson !== themeJson) return SKIP_STYLES_INCOMPLETE
  return null
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)

/** The clear script's output, checked against the candidates it was given. */
export function parseClearOutput(
  stdout: string,
  environment: string,
  candidates: ClearCandidate[]
): ClearResult {
  const start = stdout.indexOf(CLEAR_START_MARKER)
  const end = stdout.lastIndexOf(CLEAR_END_MARKER)
  if (start === -1 || end < start + CLEAR_START_MARKER.length) {
    throw new BakeError(`Environment "${environment}" returned no clear result.`)
  }
  let data: unknown
  try {
    data = JSON.parse(stdout.slice(start + CLEAR_START_MARKER.length, end))
  } catch {
    throw new BakeError(
      `Environment "${environment}" returned a clear result that is not valid JSON.`
    )
  }
  const shape = () =>
    new BakeError(`Environment "${environment}" returned a clear result with an unexpected shape.`)
  if (!isObject(data) || !Array.isArray(data.cleared) || !Array.isArray(data.failed)) throw shape()
  if (data.error !== undefined) {
    throw new BakeError(
      `Environment "${environment}" refused the clear input: ${String(data.error)}.`
    )
  }

  const byKey = new Map(candidates.map((c) => [c.key, c]))
  const answered = new Set<string>()
  const result: ClearResult = { cleared: [], failed: [] }
  const claim = (key: unknown): string => {
    if (typeof key !== 'string' || !byKey.has(key) || answered.has(key)) throw shape()
    answered.add(key)
    return key
  }
  for (const c of data.cleared) {
    if (!isObject(c)) throw shape()
    const key = claim(c.key)
    const action = byKey.get(key)!.type === 'wp_global_styles' ? 'reset' : 'trashed'
    if (c.action !== action || !Number.isSafeInteger(c.postId) || (c.postId as number) <= 0) {
      throw shape()
    }
    result.cleared.push({ key, postId: c.postId as number, action })
  }
  for (const f of data.failed) {
    if (!isObject(f) || typeof f.reason !== 'string') throw shape()
    result.failed.push({ key: claim(f.key), reason: f.reason })
  }
  for (const c of candidates) {
    if (!answered.has(c.key)) {
      result.failed.push({ key: c.key, reason: 'the site returned no result for it' })
    }
  }
  return result
}

/** Added to a failure once the clear script may have run: part of it may have taken effect. */
export const CLEAR_MAY_HAVE_RUN =
  'Some items may already be in the trash (and Global Styles reset); check with: ' +
  'wp post list --post_type=wp_template,wp_template_part --post_status=trash'

/**
 * Trashes the template and part posts and resets the styles record of `candidates` on the site,
 * each only after the PHP checks it again. Nothing runs for no candidates.
 */
export async function runClear(
  env: BakeEnvironment,
  themeSlug: string,
  candidates: ClearCandidate[],
  deps: WpEvalDeps = {}
): Promise<ClearResult> {
  const code = buildClearCode(themeSlug, candidates)
  if (candidates.length === 0) return { cleared: [], failed: [] }
  try {
    const stdout = await runWpEval(env, code, deps, 'clear')
    return parseClearOutput(stdout, env.name, candidates)
  } catch (error) {
    if (!(error instanceof BakeError)) throw error
    throw new BakeError(`${error.message} ${CLEAR_MAY_HAVE_RUN}`)
  }
}
