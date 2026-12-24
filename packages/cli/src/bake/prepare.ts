import { BakeError } from './errors'
import { normalise, sha256 } from './hash'
import {
  MANIFEST_FILE,
  cancelClear,
  emptyManifest,
  queueClear,
  recordItem,
  recordMenu,
  serializeManifest,
  setOpenFlags,
} from './manifest'
import type { BakeManifest } from './manifest'
import type { FontPlan } from './fonts'
import type { MergeResult } from './merge-styles'
import { prepareStylesAndFonts } from './prepare-styles'
import type { FontFlag } from './prepare-styles'
import { itemDbHash } from './in-step'
import { carriesMenuRef } from './plan'
import type { BakePlan, PlanItem } from './plan'
import type { Reference } from './references'
import {
  isHierarchySlug,
  partArea,
  registerCustomTemplate,
  registerTemplatePart,
} from './registration'
import type { SiteItem, SiteSnapshot } from './reader'
import { makePortable } from './transforms'
import { stylesFileHash } from './styles'
import { hasPhpTag, patternFileText, themeFileHash } from './patterns'
import { themeFilePath } from './write'
import type { FileWrite } from './write'
import type { TokensBakeReport } from './tokens'
import type { TokenFile } from '../tokens'
import { parseThemeJson } from '../utils/theme-json-edit'

export type Resolution = 'bake' | 'clear' | 'skip'

export interface BakeInput {
  plan: BakePlan
  snapshot: SiteSnapshot
  themeJson: string | null // current theme.json text; null when the theme has none
  files: Map<string, string | null> // relPath → current file content (null = no file)
  manifest: BakeManifest | null
  decisions: Map<string, Resolution> // item key → resolution; items with no decision are untouched
  now: string // ISO timestamp for bakedAt
  /** The font plan (from fontNeeds) and each copy's bytes, keyed by relPath; an Error when the fetch failed. */
  fonts: { plan: FontPlan; bytes: Map<string, Buffer | Error> }
  /** Font files the theme already has at a copy's relPath, keyed by relPath. Missing: no file. */
  existingFonts: Map<string, Buffer>
  /** The theme's design token files (tokens/*.json); empty or missing when it has none. */
  tokenFiles?: TokenFile[]
}

export interface BakeSummaryItem {
  key: string
  resolution: Resolution
  file: string
  inlinedMenus: number[]
  flags: Reference[]
  registered?: 'customTemplates' | 'templateParts'
  /** Something the user must do by hand, for example register a part without a theme.json. */
  note?: string
}

export interface BakeOutput {
  writes: FileWrite[] // font files, theme files, then theme.json (if changed), then the manifest last
  manifest: BakeManifest
  summary: BakeSummaryItem[]
  refused: Array<{ key: string; reason: string }>
  /** Font files written, by relPath. */
  fonts: string[]
  /** Fonts that could not be copied or registered. They never block a bake. */
  fontFlags: FontFlag[]
  /** Installed or activated fonts used nowhere: not copied. */
  unusedFonts: string[]
  /** Parts of the Global Styles record theme.json cannot hold, from the merge. */
  reported: MergeResult['reported']
  /** The style variation the site's Global Styles record names, else null. */
  styleVariation: string | null
  /** Global Styles preset changes written back to the design token files that own them. */
  tokens: TokensBakeReport
}

function listedCustomTemplate(themeJson: string | null, slug: string): boolean {
  if (themeJson === null) return false
  const list = parseThemeJson(themeJson).customTemplates
  return (
    Array.isArray(list) &&
    list.some((e) => e && typeof e === 'object' && (e as { name?: unknown }).name === slug)
  )
}

/**
 * True when theme.json's `key` list already has an entry with every field of `entry`
 * (extra fields, such as a template's `postTypes`, are allowed).
 */
function listsEntry(
  themeJson: string,
  key: 'templateParts' | 'customTemplates',
  entry: Record<string, string>
): boolean {
  const list = parseThemeJson(themeJson)[key]
  return (
    Array.isArray(list) &&
    list.some(
      (e) =>
        e !== null &&
        typeof e === 'object' &&
        Object.entries(entry).every(
          ([field, value]) => (e as Record<string, unknown>)[field] === value
        )
    )
  )
}

/**
 * Rewrites pattern entries recorded over the markup only (no `hashVersion`) to the whole-file
 * hash, when the file is still what was recorded. A file changed since then keeps its old entry,
 * so the change is still noticed. Entries this bake recorded already have `hashVersion: 2`.
 */
function upgradePatternHashes(manifest: BakeManifest, input: BakeInput): BakeManifest {
  const env = input.plan.environment
  let out = manifest
  for (const item of input.plan.items) {
    if (item.kind !== 'pattern') continue
    const recorded = out.environments[env]?.items?.[item.key]
    if (!recorded || recorded.hashVersion === 2 || typeof recorded.fileHash !== 'string') continue
    let relPath: string
    try {
      relPath = themeFilePath('pattern', item.slug ?? '')
    } catch {
      continue
    }
    const text = input.files.get(relPath)
    if (typeof text !== 'string') continue
    if (themeFileHash(item, text, recorded) !== recorded.fileHash) continue
    out = recordItem(out, env, item.key, {
      ...recorded,
      fileHash: themeFileHash(item, text),
      hashVersion: 2,
    })
  }
  return out
}

/**
 * Turns the user's decisions into the exact file writes, the updated manifest and a summary.
 * Pure: it reads nothing and writes nothing. Writes go font files first, then templates and
 * parts, then theme.json, then the manifest.
 */
export function prepareBake(input: BakeInput): BakeOutput {
  const { plan, snapshot, files, decisions, now } = input
  const env = plan.environment
  const writes: FileWrite[] = []
  const summary: BakeSummaryItem[] = []
  const refused: BakeOutput['refused'] = []
  let manifest = input.manifest ?? emptyManifest()
  let themeJson: string | null = input.themeJson
  const navigation = new Map(snapshot.navigation.map((n) => [n.id, n]))
  const navigationContent = new Map(snapshot.navigation.map((n) => [n.id, { content: n.content }]))
  let handled = 0

  // The synced patterns the theme holds after this bake: baked or kept now, or already in step.
  // Baked `wp:block` refs to them become `wp:pattern` blocks.
  const patterns = new Map<number, string>()
  for (const p of plan.patterns) {
    const decision = decisions.get(p.key)
    if (decision === 'bake' || decision === 'clear' || p.status === 'in-step') {
      patterns.set(p.id, p.slug)
    }
  }

  // An in-step item writes no file: its database copy is recorded as held by the file, and queued.
  const queueInStep = (item: PlanItem, fileHash: string): void => {
    const dbHash = itemDbHash(item, snapshot)
    if (item.kind === 'pattern' || dbHash === null) return
    manifest = recordItem(manifest, env, item.key, {
      dbHash,
      fileHash,
      bakedAt: now,
      resolution: 'bake',
    })
    manifest = queueClear(manifest, env, item.key, dbHash)
    summary.push({
      key: item.key,
      resolution: 'clear',
      file: item.file,
      inlinedMenus: [],
      flags: [],
    })
    handled++
  }

  for (const item of plan.items as PlanItem[]) {
    const resolution = decisions.get(item.key)
    if (!resolution || item.kind === 'styles') continue
    if (item.classification.status === 'in-step') {
      const fileContent = files.get(item.file) ?? null
      if (resolution === 'clear' && fileContent !== null) {
        queueInStep(item, themeFileHash(item, fileContent))
      }
      continue
    }
    const slug = item.slug ?? ''
    let relPath: string
    try {
      relPath = themeFilePath(item.kind, slug)
    } catch (err) {
      refused.push({ key: item.key, reason: err instanceof BakeError ? err.message : String(err) })
      continue
    }
    if (!files.has(relPath)) throw new BakeError(`internal: no file state for ${relPath}`)
    const before = files.get(relPath) ?? null
    if (resolution === 'clear' && before === null) {
      refused.push({
        key: item.key,
        reason: `clearing would leave no copy (the theme has no ${relPath})`,
      })
      continue
    }
    const pattern =
      item.kind === 'pattern' ? snapshot.syncedPatterns.find((p) => p.slug === slug) : undefined
    const planned = plan.patterns.find((p) => p.key === item.key)
    const site: Pick<SiteItem, 'content' | 'title' | 'area'> | undefined =
      item.kind === 'pattern'
        ? pattern && { content: pattern.content, title: pattern.title, area: null }
        : snapshot.templates.find(
            (t) =>
              t.slug === slug &&
              t.type === (item.kind === 'template' ? 'wp_template' : 'wp_template_part')
          )
    if (!site || (item.kind === 'pattern' && !planned)) {
      refused.push({ key: item.key, reason: `${item.key} is not in the site snapshot` })
      continue
    }

    const dbHash = sha256(normalise(site.content))
    const entry: BakeSummaryItem = {
      key: item.key,
      resolution,
      file: relPath,
      inlinedMenus: [],
      flags: [],
    }

    if (resolution === 'bake') {
      const portable = makePortable(site.content, {
        homeUrl: snapshot.site.homeUrl,
        navigation: navigationContent,
        patterns,
      })
      // The plan refuses synced patterns whose content holds `<?`, but inlined menus come from
      // other posts: check the markup that would actually land in the PHP file.
      if (pattern && hasPhpTag(portable.content)) {
        refused.push({
          key: item.key,
          reason: 'an inlined menu holds "<?", which PHP would run in a pattern file',
        })
        continue
      }
      const content =
        pattern && planned
          ? patternFileText({
              id: pattern.id,
              title: pattern.title,
              slug: planned.slug,
              body: portable.content,
            })
          : portable.content
      writes.push({ relPath, content })
      manifest = recordItem(manifest, env, item.key, {
        dbHash,
        fileHash: themeFileHash(item, content),
        ...(item.kind === 'pattern' ? { hashVersion: 2 as const } : {}),
        bakedAt: now,
        resolution: 'bake',
      })
      manifest = queueClear(manifest, env, item.key, dbHash)
      for (const id of portable.inlinedMenus) {
        const menu = navigation.get(id)
        if (menu) manifest = recordMenu(manifest, env, id, sha256(normalise(menu.content)), relPath)
      }
      manifest = setOpenFlags(manifest, env, item.key, portable.flags)
      entry.inlinedMenus = portable.inlinedMenus
      entry.flags = portable.flags

      if (before === null && item.kind !== 'pattern') {
        try {
          const title = site.title || slug
          if (item.kind === 'part') {
            const entryJson = { name: slug, title, area: partArea(site.area) }
            if (themeJson === null) {
              entry.note = `theme.json not found: add ${JSON.stringify(entryJson)} to its templateParts`
            } else {
              // Already listed as it is: leave theme.json alone and report nothing.
              if (!listsEntry(themeJson, 'templateParts', entryJson)) {
                themeJson = registerTemplatePart(themeJson, entryJson)
                entry.registered = 'templateParts'
              }
            }
          } else if (
            !item.plugin &&
            (!isHierarchySlug(slug) || listedCustomTemplate(themeJson, slug))
          ) {
            if (themeJson === null) {
              entry.note = `theme.json not found: add ${JSON.stringify({ name: slug, title })} to its customTemplates`
            } else {
              if (!listsEntry(themeJson, 'customTemplates', { name: slug, title })) {
                themeJson = registerCustomTemplate(themeJson, { name: slug, title })
                entry.registered = 'customTemplates'
              }
            }
          }
        } catch (err) {
          if (err instanceof BakeError) throw err
          const detail = err instanceof Error ? err.message : String(err)
          throw new BakeError(
            detail.startsWith('theme.json') ? detail : `theme.json is not valid JSON: ${detail}`
          )
        }
      }
    } else {
      manifest = recordItem(manifest, env, item.key, {
        dbHash,
        fileHash: before === null ? null : themeFileHash(item, before),
        ...(item.kind === 'pattern' ? { hashVersion: 2 as const } : {}),
        bakedAt: now,
        resolution,
      })
      // A skip keeps the database copy, so it also cancels a clear an earlier bake queued.
      manifest =
        resolution === 'clear'
          ? queueClear(manifest, env, item.key, dbHash)
          : cancelClear(manifest, env, item.key)
      if (resolution === 'clear') {
        // Keeping the file accepts the links it inlined: record the menus edited since then at
        // their current hash, so they no longer hold the clear back.
        for (const menu of plan.openMenus) {
          const post = navigation.get(menu.id)
          if (!post || !menu.inlinedInto.includes(relPath) || !carriesMenuRef(item, menu.id)) {
            continue
          }
          manifest = recordMenu(manifest, env, menu.id, sha256(normalise(post.content)), relPath)
        }
      }
    }
    summary.push(entry)
    handled++
  }

  const stylesItem = plan.items.find((i) => i.kind === 'styles')
  const stylesDecision = stylesItem ? decisions.get(stylesItem.key) : undefined
  const styles = prepareStylesAndFonts({
    env,
    resolution: stylesItem?.classification.status === 'in-step' ? undefined : stylesDecision,
    snapshot,
    themeJson,
    manifest,
    fonts: input.fonts,
    existingFonts: input.existingFonts,
    now,
    tokenFiles: input.tokenFiles,
  })
  themeJson = styles.themeJson
  manifest = styles.manifest
  if (styles.refused) refused.push(styles.refused)
  if (
    stylesItem?.classification.status === 'in-step' &&
    stylesDecision === 'clear' &&
    themeJson !== null
  ) {
    queueInStep(stylesItem, stylesFileHash(parseThemeJson(themeJson)))
  }
  if (styles.handled) {
    summary.push({
      key: 'styles',
      resolution: styles.handled,
      file: 'theme.json',
      inlinedMenus: [],
      flags: styles.flags,
    })
    handled++
  }

  if (handled > 0 || styles.recorded) manifest = upgradePatternHashes(manifest, input)

  const ordered: FileWrite[] = [...styles.fontWrites, ...writes, ...styles.tokens.writes]
  if (themeJson !== null && themeJson !== input.themeJson)
    ordered.push({ relPath: 'theme.json', content: themeJson })
  if (handled > 0 || styles.recorded)
    ordered.push({ relPath: MANIFEST_FILE, content: serializeManifest(manifest) })
  return {
    writes: ordered,
    manifest,
    summary,
    refused,
    fonts: styles.fonts,
    fontFlags: styles.fontFlags,
    unusedFonts: input.fonts.plan.unused,
    reported: styles.reported,
    styleVariation: snapshot.styleVariation,
    tokens: styles.tokens,
  }
}
