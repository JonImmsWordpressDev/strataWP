import fs from 'fs-extra'
import path from 'path'
import { BakeError } from './errors'
import { classifyItem } from './classify'
import { bakedContent, fontUsedText, themeJsonObject } from './font-needs'
import { planFonts } from './fonts'
import { normalise, sha256, stableStringify } from './hash'
import type { BakeManifest } from './manifest'
import { scanReferences } from './references'
import type { Reference } from './references'
import type { SiteItem, SiteSnapshot } from './reader'
import { stylesDbHash, stylesFileHash, stylesInStep, userStyles } from './styles'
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

async function readFileOrNull(file: string): Promise<string | null> {
  return (await fs.pathExists(file)) ? fs.readFile(file, 'utf8') : null
}

/** Every `templates/*.html` and `parts/*.html` file of the theme, relPath to content. */
async function themeBlockFiles(themeDir: string): Promise<Map<string, string>> {
  const files = new Map<string, string>()
  for (const folder of ['templates', 'parts']) {
    const dir = path.join(themeDir, folder)
    if (!(await fs.pathExists(dir))) continue
    for (const name of (await fs.readdir(dir)).sort()) {
      if (!name.endsWith('.html')) continue
      const file = path.join(dir, name)
      if ((await fs.stat(file)).isFile())
        files.set(`${folder}/${name}`, await fs.readFile(file, 'utf8'))
    }
  }
  return files
}

/** The fonts a bake of the items whose status is `bake` would copy, and the unused ones. */
async function planFontNeeds(
  themeDir: string,
  snapshot: SiteSnapshot,
  items: PlanItem[]
): Promise<BakePlan['fonts']> {
  const baked = new Map<string, string>()
  let user: ReturnType<typeof userStyles> = null
  for (const item of items) {
    if (item.classification.status !== 'bake') continue
    if (item.kind === 'styles') {
      user = snapshot.globalStyles ? userStyles(snapshot.globalStyles.content) : null
      continue
    }
    const entry = bakedContent(item, snapshot)
    if (entry) baked.set(entry[0], entry[1])
  }
  const themeJson = themeJsonObject(await readFileOrNull(path.join(themeDir, 'theme.json')))
  const files = await themeBlockFiles(themeDir)
  const fonts = planFonts({
    snapshotFonts: snapshot.fonts,
    user,
    usedText: fontUsedText({ files, baked, user, themeJson }),
    themeJson,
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
    if (fileContent !== null && flaggedKeys.has(key)) {
      for (const r of scanReferences(fileContent, snapshot.site.homeUrl)) {
        openFlags.push({ key, file, kind: r.kind, line: r.line, detail: r.detail })
      }
    }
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
          references: [],
          origin: null,
          plugin: null,
        },
        true
      )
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

  const openMenus: BakePlan['openMenus'] = []
  for (const [id, menu] of Object.entries(manifestEnv?.menus ?? {})) {
    const post = snapshot.navigation.find((n) => String(n.id) === id)
    if (post && sha256(normalise(post.content)) !== menu.hash) {
      openMenus.push({ id: post.id, title: post.title, inlinedInto: menu.inlinedInto })
    }
  }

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
