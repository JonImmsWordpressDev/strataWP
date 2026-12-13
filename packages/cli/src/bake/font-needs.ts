/**
 * Which fonts a bake needs, worked out before any font bytes are fetched. The plan and the bake
 * share these helpers, so they agree on which fonts are used. Only `themeBlockFiles` reads the
 * file system; nothing here uses the network.
 */

import fs from 'fs-extra'
import path from 'path'
import { FONT_EXTENSIONS } from './font-files'
import { localFontSources, planFonts } from './fonts'
import type { FontPlan } from './fonts'
import type { BakePlan, PlanItem } from './plan'
import type { Resolution } from './prepare'
import type { SiteSnapshot } from './reader'
import { isPlainObject, userStyles } from './styles'
import type { UserStyles } from './styles'
import { themeFilePath } from './write'

type Json = Record<string, unknown>

/**
 * A deep copy of a theme.json-shaped object without its `fontFamilies` definitions (under
 * `settings.typography` and `settings.blocks.<name>.typography`), so a definition's own fontFace
 * "fontFamily" never counts as a use of that font.
 */
export function withoutFontFamilies(value: unknown): unknown {
  if (!isPlainObject(value)) return value
  const copy = JSON.parse(JSON.stringify(value)) as Json
  const strip = (settings: unknown): void => {
    if (isPlainObject(settings) && isPlainObject(settings.typography)) {
      delete settings.typography.fontFamilies
    }
  }
  const settings = copy.settings
  strip(settings)
  if (isPlainObject(settings) && isPlainObject(settings.blocks)) {
    for (const block of Object.values(settings.blocks)) strip(block)
  }
  return copy
}

/**
 * The texts whose font references count as uses: the theme's template and part files (a file
 * about to be baked counts with its database content instead), plus theme.json and the baked
 * Global Styles record, both without their fontFamilies definitions.
 */
export function fontUsedText(input: {
  files: Iterable<[string, string | null]>
  baked: Map<string, string> // relPath -> database content of an item being baked
  user: UserStyles | null
  themeJson: object | null
}): string[] {
  const text: string[] = []
  for (const [relPath, content] of input.files) {
    if (content !== null && !input.baked.has(relPath)) text.push(content)
  }
  text.push(...input.baked.values())
  if (input.themeJson) text.push(JSON.stringify(withoutFontFamilies(input.themeJson)))
  if (input.user) text.push(JSON.stringify(withoutFontFamilies(input.user)))
  return text
}

/** theme.json text parsed into an object, or null when there is none or it is not valid JSON. */
export function themeJsonObject(text: string | null): object | null {
  if (text === null) return null
  try {
    const parsed: unknown = JSON.parse(text)
    return isPlainObject(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * Every `templates/*.html` and `parts/*.html` file of the theme, relPath to content. This is the
 * `files` set both buildPlan and fontNeeds count font uses in.
 */
export async function themeBlockFiles(themeDir: string): Promise<Map<string, string>> {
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

/** The site's Global Styles record, or null when it has none or it is not valid JSON. */
function siteRecord(snapshot: SiteSnapshot): UserStyles | null {
  if (!snapshot.globalStyles) return null
  try {
    return userStyles(snapshot.globalStyles.content)
  } catch {
    return null
  }
}

/**
 * The record's `file:./` font srcs whose file the theme already has: a regular font file
 * (woff2, woff, ttf, otf) inside the theme folder once symlinks are resolved. A style variation
 * keeps its fonts in subfolders such as `assets/fonts/<name>/`, so these are trusted as they are.
 */
export async function existingThemeFontSources(
  themeDir: string,
  snapshot: SiteSnapshot
): Promise<Set<string>> {
  const found = new Set<string>()
  const srcs = localFontSources(siteRecord(snapshot))
  if (srcs.length === 0) return found
  const root = await fs.realpath(themeDir).catch(() => null)
  if (root === null) return found
  for (const src of srcs) {
    const rel = src.slice('file:./'.length)
    const ext = path.extname(rel).slice(1).toLowerCase()
    if (!(FONT_EXTENSIONS as readonly string[]).includes(ext)) continue
    const real = await fs.realpath(path.resolve(root, rel)).catch(() => null)
    if (real === null || !real.startsWith(root + path.sep)) continue
    const stat = await fs.stat(real).catch(() => null)
    if (stat?.isFile()) found.add(src)
  }
  return found
}

/** The database content of a template or part, keyed by its theme file, or null when unknown. */
function bakedContent(item: PlanItem, snapshot: SiteSnapshot): [string, string] | null {
  if (item.kind === 'styles') return null
  let relPath: string
  try {
    relPath = themeFilePath(item.kind, item.slug ?? '')
  } catch {
    return null
  }
  const type = item.kind === 'template' ? 'wp_template' : 'wp_template_part'
  const site = snapshot.templates.find((t) => t.slug === item.slug && t.type === type)
  return site ? [relPath, site.content] : null
}

/**
 * The font plan when the items `isBaked` accepts are baked: their database content replaces
 * their files, and the Global Styles record counts as a use when the styles item is one of them.
 * Whatever the styles decision, the record's families fill slugs the theme uses and theme.json
 * does not define, so a font that failed to copy is listed again on every run until it is fixed.
 * `themeFiles` comes from `existingThemeFontSources`.
 */
export function fontPlanFor(input: {
  items: PlanItem[]
  isBaked: (item: PlanItem) => boolean
  snapshot: SiteSnapshot
  files: Iterable<[string, string | null]>
  themeJson: object | null
  themeFiles?: Iterable<string>
}): FontPlan {
  const { snapshot } = input
  const baked = new Map<string, string>()
  let user: UserStyles | null = null
  for (const item of input.items) {
    if (!input.isBaked(item)) continue
    if (item.kind === 'styles') {
      user = siteRecord(snapshot)
      continue
    }
    const entry = bakedContent(item, snapshot)
    if (entry) baked.set(entry[0], entry[1])
  }
  return planFonts({
    snapshotFonts: snapshot.fonts,
    user,
    record: siteRecord(snapshot),
    usedText: fontUsedText({ files: input.files, baked, user, themeJson: input.themeJson }),
    themeJson: input.themeJson,
    themeFiles: input.themeFiles,
  })
}

/**
 * The font plan for a set of decisions. `files` must be the full set from
 * `themeBlockFiles(themeDir)` (every template and part file of the theme, not only the planned
 * items'), or the bake and the next plan can disagree on which fonts are used. `themeJson` is
 * the current theme.json text. The styles record counts as a use only when the styles item is
 * decided `bake`.
 */
export function fontNeeds(input: {
  plan: BakePlan
  snapshot: SiteSnapshot
  decisions: Map<string, Resolution>
  files: Record<string, string | null> | ReadonlyMap<string, string | null>
  themeJson: string | null
  /** From `existingThemeFontSources(themeDir, snapshot)`. */
  themeFiles?: Iterable<string>
}): FontPlan {
  const { decisions } = input
  const files: Iterable<[string, string | null]> =
    input.files instanceof Map ? input.files.entries() : Object.entries(input.files)
  return fontPlanFor({
    items: input.plan.items,
    isBaked: (item) => decisions.get(item.key) === 'bake',
    snapshot: input.snapshot,
    files,
    themeJson: themeJsonObject(input.themeJson),
    themeFiles: input.themeFiles,
  })
}
