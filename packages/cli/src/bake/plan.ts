import fs from 'fs-extra'
import path from 'path'
import { BakeError } from './errors'
import { classifyItem } from './classify'
import {
  existingThemeFontSources,
  fontPlanFor,
  themeBlockFiles,
  themeJsonObject,
} from './font-needs'
import { normalise, sha256, stableStringify } from './hash'
import type { BakeManifest } from './manifest'
import { themeFilePath } from './write'
import { scanReferences, scanStyleReferences } from './references'
import type { Reference } from './references'
import type { SiteItem, SiteSnapshot } from './reader'
import { isPlainObject, stylesDbHash, stylesFileHash, stylesInStep, userStyles } from './styles'
import type { Classification, ItemKind } from './types'

export interface PlanItem {
  key: string
  kind: ItemKind
  slug: string | null
  file: string // 'templates/x.html' | 'parts/x.html' | 'theme.json'
  classification: Classification
  dbModifiedGmt: string
  fileCommittedAt: string | null
  references: Reference[]
  origin: string | null
  plugin: string | null
  /** Navigation menu IDs edited on the site since they were inlined into this file; a bake refreshes them. */
  refreshMenus?: number[]
}

export interface BakePlan {
  environment: string
  theme: string
  site: SiteSnapshot['site']
  items: PlanItem[]
  notBaked: Array<{ kind: 'synced-pattern'; title: string }>
  otherThemes: SiteSnapshot['otherThemes']
  openMenus: Array<{ id: number; title: string; inlinedInto: string[] }> // manifest menus whose hash changed
  /** References still site-specific in a baked file whose manifest entry has open flags; `line` is the file's. */
  openFlags: Array<{ key: string; file: string; kind: string; line: number; detail: string }>
  driftCount: number // items whose status is not in-step
  warnings: string[]
  /** Font files a bake of the items shown would copy (relPaths), and installed fonts used nowhere (slugs). Not drift. */
  fonts: { needed: string[]; unused: string[] }
  /** The style variation the site's Global Styles record names, else null. */
  styleVariation: string | null
}

/** The plural spellings match the `--only=templates,parts,styles` flag. */
export type OnlyKind = ItemKind | 'templates' | 'parts'

export interface BuildPlanInput {
  environment: string
  themeDir: string
  snapshot: SiteSnapshot
  manifest: BakeManifest | null
  only?: OnlyKind[]
  committedAt: (relPath: string) => Promise<string | null>
  /** Whether the theme folder is in a git work tree. Assumed true when not given. */
  inGit?: () => Promise<boolean>
}

function wanted(only: OnlyKind[] | undefined, kind: ItemKind): boolean {
  if (!only || only.length === 0) return true
  const plural = kind === 'template' ? 'templates' : kind === 'part' ? 'parts' : 'styles'
  return only.includes(kind) || only.includes(plural as OnlyKind)
}

async function readThemeJson(themeDir: string): Promise<Record<string, unknown>> {
  const file = path.join(themeDir, 'theme.json')
  let raw: string
  try {
    raw = await fs.readFile(file, 'utf8')
  } catch {
    throw new BakeError(
      `Could not read theme.json in ${themeDir}; it is needed to compare Global Styles.`
    )
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // falls through to the error below
  }
  throw new BakeError(`theme.json in ${themeDir} is not a valid JSON object.`)
}

/** True when the item's database copy still carries a `core/navigation` ref to menu `id`. */
export function carriesMenuRef(item: PlanItem, id: number): boolean {
  const idPattern = new RegExp(`^menu ${id}(\\s|$)`)
  return item.references.some((r) => r.kind === 'menu' && idPattern.test(r.detail))
}

/** The theme file for a key's slug, or null when the slug is not a plain one (manifest keys are untrusted). */
function safeThemeFile(kind: 'template' | 'part', slug: string): string | null {
  try {
    return themeFilePath(kind, slug)
  } catch {
    return null
  }
}

async function readFileOrNull(file: string): Promise<string | null> {
  return (await fs.pathExists(file)) ? fs.readFile(file, 'utf8') : null
}

/** The fonts a bake of the items whose status is `bake` would copy, and the unused ones. */
async function planFontNeeds(
  themeDir: string,
  snapshot: SiteSnapshot,
  items: PlanItem[]
): Promise<BakePlan['fonts']> {
  const fonts = fontPlanFor({
    items,
    isBaked: (item) => item.classification.status === 'bake',
    snapshot,
    files: await themeBlockFiles(themeDir),
    themeJson: themeJsonObject(await readFileOrNull(path.join(themeDir, 'theme.json'))),
    themeFiles: await existingThemeFontSources(themeDir, snapshot),
  })
  return { needed: fonts.copies.map((c) => c.relPath), unused: fonts.unused }
}

export async function buildPlan(input: BuildPlanInput): Promise<BakePlan> {
  const { environment, themeDir, snapshot, manifest, only, committedAt } = input
  const manifestEnv = manifest?.environments?.[environment]
  const warnings: string[] = []
  if (snapshot.site.activeStylesheet !== snapshot.theme) {
    warnings.push(
      `the site's active theme is ${snapshot.site.activeStylesheet}; planning for ${snapshot.theme}`
    )
  }

  const items: PlanItem[] = []
  const openFlags: BakePlan['openFlags'] = []
  const flaggedKeys = new Set((manifestEnv?.openFlags ?? []).map((f) => f.key))
  const filesWithoutDate: boolean[] = [] // one entry per non-equal item whose file exists

  const addItem = (item: PlanItem, fileExists: boolean): void => {
    items.push(item)
    if (fileExists && item.classification.basis !== 'equal') {
      filesWithoutDate.push(item.fileCommittedAt === null)
    }
  }

  for (const t of snapshot.templates as SiteItem[]) {
    const kind: ItemKind | null =
      t.type === 'wp_template' ? 'template' : t.type === 'wp_template_part' ? 'part' : null
    if (!kind || !wanted(only, kind)) continue
    const file = `${kind === 'template' ? 'templates' : 'parts'}/${t.slug}.html`
    const key = `${kind}:${t.slug}`
    const fileContent = await readFileOrNull(path.join(themeDir, file))
    const committed = fileContent === null ? null : await committedAt(file)
    const classification = classifyItem({
      dbContent: t.content,
      dbModifiedGmt: t.modifiedGmt,
      fileContent,
      fileCommittedAt: committed,
      manifestItem: manifestEnv?.items?.[key],
    })
    addItem(
      {
        key,
        kind,
        slug: t.slug,
        file,
        classification,
        dbModifiedGmt: t.modifiedGmt,
        fileCommittedAt: committed,
        references: scanReferences(t.content, snapshot.site.homeUrl),
        origin: t.origin,
        plugin: t.plugin,
      },
      fileContent !== null
    )
  }

  if (wanted(only, 'styles') && snapshot.globalStyles) {
    const user = userStyles(snapshot.globalStyles.content)
    if (user) {
      const themeJson = await readThemeJson(themeDir)
      let classification: Classification
      let committed: string | null = null
      if (stylesInStep(user, themeJson)) {
        classification = {
          status: 'in-step',
          basis: 'equal',
          suggested: false,
          reason: 'theme.json already has these styles',
        }
      } else {
        committed = await committedAt('theme.json')
        classification = classifyItem({
          dbContent: stableStringify(user),
          dbModifiedGmt: snapshot.globalStyles.modifiedGmt,
          fileContent: stableStringify(themeJson),
          fileCommittedAt: committed,
          manifestItem: manifestEnv?.items?.['styles'],
          dbHash: stylesDbHash(user),
          fileHash: stylesFileHash(themeJson),
        })
      }
      addItem(
        {
          key: 'styles',
          kind: 'styles',
          slug: null,
          file: 'theme.json',
          classification,
          dbModifiedGmt: snapshot.globalStyles.modifiedGmt,
          fileCommittedAt: committed,
          references: scanStyleReferences(
            user,
            snapshot.site.homeUrl,
            snapshot.globalStyles.content
          ),
          origin: null,
          plugin: null,
        },
        true
      )
    }
  }

  // Open flags of templates and parts come from the manifest, not the snapshot: a cleared database
  // copy leaves the key flagged until the theme file is fixed. A key whose file is gone has none.
  for (const key of flaggedKeys) {
    const m = /^(template|part):(.+)$/.exec(key)
    if (!m) continue
    const kind = m[1] as 'template' | 'part'
    if (!wanted(only, kind)) continue
    const file = safeThemeFile(kind, m[2])
    if (!file) continue // a manifest key with an unsafe slug is ignored, never read
    const fileContent = await readFileOrNull(path.join(themeDir, file))
    if (fileContent === null) continue
    for (const r of scanReferences(fileContent, snapshot.site.homeUrl)) {
      openFlags.push({ key, file, kind: r.kind, line: r.line, detail: r.detail })
    }
  }

  // Open styles flags: the URLs still in theme.json's settings and styles, by theme.json line.
  if (wanted(only, 'styles') && flaggedKeys.has('styles')) {
    const text = await readFileOrNull(path.join(themeDir, 'theme.json'))
    const parsed = themeJsonObject(text)
    if (text !== null && isPlainObject(parsed)) {
      const values = { settings: parsed.settings, styles: parsed.styles }
      for (const r of scanStyleReferences(values, snapshot.site.homeUrl, text)) {
        openFlags.push({
          key: 'styles',
          file: 'theme.json',
          kind: r.kind,
          line: r.line,
          detail: r.detail,
        })
      }
    }
  }

  if (filesWithoutDate.length > 0 && filesWithoutDate.every(Boolean)) {
    const inGit = input.inGit ? await input.inGit() : true
    warnings.push(
      inGit
        ? 'no listed theme file has a commit date (uncommitted changes?)'
        : 'the theme folder is not in git, so no date suggestions can be made'
    )
  }

  const editedMenus: BakePlan['openMenus'] = []
  for (const [id, menu] of Object.entries(manifestEnv?.menus ?? {})) {
    const post = snapshot.navigation.find((n) => String(n.id) === id)
    if (post && sha256(normalise(post.content)) !== menu.hash) {
      editedMenus.push({ id: post.id, title: post.title, inlinedInto: menu.inlinedInto })
    }
  }

  // An in-step file whose inlined menu was edited is refreshed by a bake from the item's database
  // content, which still carries the menu ref. The menus left in openMenus have no such file in the plan.
  const refreshed = new Set<string>()
  for (const menu of editedMenus) {
    for (const item of items) {
      if (item.kind === 'styles' || !menu.inlinedInto.includes(item.file)) continue
      // Only a database copy that still carries the menu ref can be re-inlined by a bake.
      if (!carriesMenuRef(item, menu.id)) continue
      if (item.classification.status === 'clear') {
        // The file changed since the bake and the menu changed on the site: a refresh would lose
        // the file's change and a clear would make the stale links permanent, so the user decides.
        item.classification = {
          status: 'conflict',
          basis: 'manifest',
          suggested: false,
          reason: `file changed since last bake and menu ${menu.id} "${menu.title}" was edited after it was inlined`,
        }
        continue
      }
      if (item.classification.status === 'in-step') {
        item.classification = {
          status: 'bake',
          basis: 'manifest',
          suggested: false,
          reason: `menu ${menu.id} "${menu.title}" was edited after it was inlined; refresh`,
        }
        item.refreshMenus = []
      }
      if (!item.refreshMenus) continue
      item.refreshMenus.push(menu.id)
      refreshed.add(`${menu.id}:${item.file}`)
    }
  }
  // A file whose key was cleared (no database copy, nothing pending) can no longer be refreshed
  // from the site, so it does not keep the menu open.
  const siteKeys = new Set(
    (snapshot.templates as SiteItem[]).map(
      (t) => `${t.type === 'wp_template' ? 'template' : 'part'}:${t.slug}`
    )
  )
  const pendingKeys = new Set((manifestEnv?.pendingClear ?? []).map((c) => c.key))
  const isCleared = (file: string): boolean => {
    const m = /^(templates|parts)\/(.+)\.html$/.exec(file)
    if (!m || !safeThemeFile(m[1] === 'templates' ? 'template' : 'part', m[2])) return false
    const key = `${m[1] === 'templates' ? 'template' : 'part'}:${m[2]}`
    return !siteKeys.has(key) && !pendingKeys.has(key)
  }
  const openMenus = editedMenus.filter(
    (m) =>
      m.inlinedInto.length === 0 ||
      m.inlinedInto.some((f) => !refreshed.has(`${m.id}:${f}`) && !isCleared(f))
  )

  return {
    environment,
    theme: snapshot.theme,
    site: snapshot.site,
    items,
    notBaked: snapshot.syncedPatterns.map((p) => ({
      kind: 'synced-pattern' as const,
      title: p.title,
    })),
    otherThemes: snapshot.otherThemes,
    openMenus,
    openFlags,
    driftCount: items.filter((i) => i.classification.status !== 'in-step').length,
    warnings,
    fonts: await planFontNeeds(themeDir, snapshot, items),
    styleVariation: snapshot.styleVariation,
  }
}
