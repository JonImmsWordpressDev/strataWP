import chalk from 'chalk'
import fs from 'fs-extra'
import path from 'path'
import prompts from 'prompts'
import { reviewTheme } from '@stratawp/theme-review'
import {
  BakeError,
  MANIFEST_FILE,
  isPlainObject,
  userStyles,
  applyWrites,
  buildPlan,
  queuedKeys,
  existingThemeFontSources,
  fetchFontBytes,
  fontNeeds,
  readExistingFonts,
  themeBlockFiles,
  decideResolutions,
  prepareBake,
  themeFilePath,
  uncommittedFiles,
  fileCommittedAt,
  isGitRepo,
  formatPlanText,
  loadBakeEnvironment,
  readManifest,
  readSite,
  readSiteFontFiles,
  downloadFont,
  assertThemeDir,
  checkPendingClears,
  clearedManifest,
  runClear,
  serializeManifest,
} from '../bake'
import { readTokenFiles } from '../tokens'
import type {
  Ask,
  Asker,
  BakeManifest,
  ClearCandidate,
  OnlyKind,
  PlanItem,
  SiteSnapshot,
} from '../bake'

export interface BakePlanOptions {
  only?: string
  json?: boolean
  theme?: string
}

export interface BakePlanDeps {
  readSite?: typeof readSite
  committedAt?: (relPath: string) => Promise<string | null>
  inGit?: () => Promise<boolean>
  cwd?: string
}

const VALID_ONLY = ['templates', 'parts', 'patterns', 'styles'] as const
const FONTS_ONLY_MESSAGE =
  'fonts are baked with the styles, templates, parts and patterns that use them; use --only styles, templates, parts or patterns'

function parseOnly(value: string | undefined): OnlyKind[] | undefined {
  if (!value) return undefined
  const parts = value
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  for (const part of parts) {
    if (part === 'fonts') throw new BakeError(FONTS_ONLY_MESSAGE)
    if (!(VALID_ONLY as readonly string[]).includes(part)) {
      throw new BakeError(`Unknown --only value "${part}". Valid values: ${VALID_ONLY.join(', ')}.`)
    }
  }
  return parts as OnlyKind[]
}

async function loadPlan(
  environment: string,
  options: { only?: string; theme?: string },
  deps: BakePlanDeps,
  cwd: string,
  only: OnlyKind[] | undefined
) {
  await assertThemeDir(cwd)
  const slug = options.theme ?? path.basename(cwd)
  const env = await loadBakeEnvironment(cwd, environment)
  const manifest = await readManifest(cwd)
  const snapshot = await (deps.readSite ?? readSite)(env, slug)
  const plan = await buildPlan({
    environment,
    themeDir: cwd,
    snapshot,
    manifest,
    only,
    committedAt: deps.committedAt ?? ((rel) => fileCommittedAt(cwd, rel)),
    inGit: deps.inGit ?? (() => isGitRepo(cwd)),
  })
  return { plan, snapshot, manifest, env, queued: queuedKeys(plan, snapshot, manifest) }
}

function reportBakeError(error: unknown): void {
  if (error instanceof BakeError) {
    console.error(chalk.red(error.message))
    process.exitCode = 1
    return
  }
  throw error
}

/**
 * Read-only: reads Site Editor templates, parts and Global Styles from the
 * environment and reports how they differ from the theme files.
 */
export async function bakePlanCommand(
  environment: string,
  options: BakePlanOptions,
  deps: BakePlanDeps = {}
): Promise<void> {
  const cwd = deps.cwd ?? process.cwd()
  try {
    const only = parseOnly(options.only)
    const { plan, queued } = await loadPlan(environment, options, deps, cwd, only)
    console.log(options.json ? JSON.stringify(plan, null, 2) : formatPlanText(plan, queued))
  } catch (error) {
    reportBakeError(error)
  }
}

export interface BakeOptions {
  only?: string
  dryRun?: boolean
  yesToSafe?: boolean
  acceptSuggested?: boolean
  force?: boolean
  theme?: string
}

export interface BakeDeps extends BakePlanDeps {
  ask?: Asker
  interactive?: boolean
  now?: () => string
  /** Test seams for the font fetchers: no network or `wp eval` in tests. */
  readFontFiles?: typeof readSiteFontFiles
  downloadFont?: typeof downloadFont
}

/** The default asker: prompts for a yes/no, or for bake / clear / skip / show both. */
const promptAsker: Asker = async (q: Ask) => {
  if (q.kind === 'confirm') {
    const r = await prompts({ type: 'confirm', name: 'v', message: q.message, initial: true })
    return r.v as boolean
  }
  const r = await prompts({
    type: 'select',
    name: 'v',
    message: q.message,
    choices: [
      { title: 'Bake the database copy into the file', value: 'bake' },
      { title: 'Clear the database copy and keep the file', value: 'clear' },
      { title: 'Skip for now', value: 'skip' },
      { title: 'Show both versions', value: 'show' },
    ],
  })
  return r.v as 'bake' | 'clear' | 'skip' | 'show'
}

/** The `settings` and `styles` of a theme.json-shaped object as pretty JSON, for "show both". */
function stylesJson(value: { settings?: unknown; styles?: unknown }): string {
  return JSON.stringify({ settings: value.settings ?? {}, styles: value.styles ?? {} }, null, 2)
}

function showBothFor(
  snapshot: SiteSnapshot,
  environment: string,
  cwd: string
): (item: PlanItem) => Promise<void> {
  return async (item) => {
    if (item.kind === 'styles') {
      // The record against theme.json: their settings and styles, the parts a styles bake merges.
      const user = snapshot.globalStyles ? userStyles(snapshot.globalStyles.content) : null
      const text = await readOrNull(path.join(cwd, 'theme.json'))
      let file: unknown = null
      try {
        file = text === null ? null : JSON.parse(text)
      } catch {
        file = null
      }
      console.log(`── database version (${environment}) ──`)
      console.log(user ? stylesJson(user) : '(not on the site)')
      console.log(`── file version (theme.json) ──`)
      console.log(isPlainObject(file) ? stylesJson(file) : (text ?? '(no file)'))
      return
    }
    const site =
      item.kind === 'pattern'
        ? snapshot.syncedPatterns.find((p) => p.slug === item.slug)
        : snapshot.templates.find(
            (t) =>
              t.slug === item.slug &&
              t.type === (item.kind === 'template' ? 'wp_template' : 'wp_template_part')
          )
    const file = (await fs.pathExists(path.join(cwd, item.file)))
      ? await fs.readFile(path.join(cwd, item.file), 'utf8')
      : null
    console.log(`── database version (${environment}) ──`)
    console.log(site?.content ?? '(not on the site)')
    console.log(`── file version (${item.file}) ──`)
    console.log(file ?? '(no file)')
  }
}

async function readOrNull(file: string): Promise<string | null> {
  return (await fs.pathExists(file)) ? fs.readFile(file, 'utf8') : null
}

/** The top-level keys whose value differs between two theme.json texts. */
function touchedKeys(before: string | null, after: string): string[] {
  const parse = (text: string | null): Record<string, unknown> => {
    try {
      const value = text === null ? {} : JSON.parse(text)
      return value && typeof value === 'object' ? value : {}
    } catch {
      return {}
    }
  }
  const a = parse(before)
  const b = parse(after)
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])
  )
}

const norm = (p: string) => path.posix.normalize(p.split(path.sep).join('/')).replace(/^\.\//, '')

/**
 * Bakes Site Editor templates and parts into theme files, and Global Styles into theme.json,
 * copying the fonts they use into assets/fonts/. Reads the site, never writes to it: database
 * copies that were baked or cleared are only queued in the manifest for a later deploy.
 */
export async function bakeCommand(
  environment: string,
  options: BakeOptions,
  deps: BakeDeps = {}
): Promise<void> {
  const cwd = deps.cwd ?? process.cwd()
  try {
    const only = parseOnly(options.only)
    const { plan, snapshot, manifest, env, queued } = await loadPlan(
      environment,
      options,
      deps,
      cwd,
      only
    )
    console.log(formatPlanText(plan, queued))

    const decided = await decideResolutions(
      plan,
      {
        yesToSafe: options.yesToSafe === true,
        acceptSuggested: options.acceptSuggested === true,
        interactive: deps.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY),
        queued,
        showBoth: showBothFor(snapshot, environment, cwd),
      },
      deps.ask ?? promptAsker
    )
    if (decided.stopped) {
      console.log('Bake cancelled; nothing was written.')
      process.exitCode = 1
      return
    }

    const files = new Map<string, string | null>()
    for (const item of plan.items) {
      if (item.kind === 'styles') continue
      let rel: string
      try {
        rel = themeFilePath(item.kind, item.slug ?? '')
      } catch {
        continue // prepareBake refuses the item
      }
      files.set(rel, await readOrNull(path.join(cwd, rel)))
    }
    const themeJson = await readOrNull(path.join(cwd, 'theme.json'))
    const fontPlan = fontNeeds({
      plan,
      snapshot,
      decisions: decided.decisions,
      files: await themeBlockFiles(cwd),
      themeJson,
      themeFiles: await existingThemeFontSources(cwd, snapshot),
    })
    const existingFonts = await readExistingFonts(cwd, fontPlan)
    // A dry run fetches nothing: each copy gets stand-in bytes so the plan shows what would be written.
    const fontBytes = options.dryRun
      ? new Map<string, Buffer | Error>(
          fontPlan.copies.map((c) => [
            c.relPath,
            existingFonts.get(c.relPath) ?? Buffer.from('dry-run'),
          ])
        )
      : await fetchFontBytes(env, fontPlan, {
          readSiteFontFiles: deps.readFontFiles,
          downloadFont: deps.downloadFont,
        })
    const result = prepareBake({
      plan: plan,
      snapshot,
      themeJson,
      files,
      manifest,
      decisions: decided.decisions,
      now: (deps.now ?? (() => new Date().toISOString()))(),
      fonts: { plan: fontPlan, bytes: fontBytes },
      existingFonts,
      tokenFiles: readTokenFiles(cwd),
    })

    const targets = result.writes.map((w) => w.relPath).filter((r) => r !== MANIFEST_FILE)
    const dirty = options.force ? [] : await uncommittedFiles(cwd, targets)
    if (dirty.length > 0 && !options.dryRun) {
      throw new BakeError(
        `Refusing to bake: these files have uncommitted changes:\n  ${dirty.join('\n  ')}\n` +
          'Commit or stash them, or pass --force to overwrite them.'
      )
    }

    for (const r of result.refused) console.log(chalk.yellow(`Refused ${r.key}: ${r.reason}`))
    const fontTargets = new Set(fontPlan.copies.map((c) => c.relPath))
    const sourceOf = (rel: string): string => {
      const from = fontPlan.copies.find((c) => c.relPath === rel)?.from
      return from && 'site' in from ? `site file ${from.site}` : `download ${from?.url ?? ''}`
    }
    const dryRunTense = options.dryRun === true
    /** Font, default-preset, variation and design token notes. Flags never change the exit code. */
    const fontReport = () => {
      if (result.styleVariation) {
        console.log(`Style variation "${result.styleVariation}" was active on the site.`)
      }
      for (const f of result.fontFlags) {
        console.log(chalk.yellow(`  flag font ${f.slug}: ${f.detail}`))
      }
      if (result.unusedFonts.length > 0) {
        console.log(`Unused installed fonts (not copied):`)
        for (const slug of result.unusedFonts) console.log(`  ${slug}`)
      }
      if (result.reported.length > 0) {
        console.log('Not baked (theme.json cannot hold these):')
        for (const r of result.reported) console.log(`  ${r.path}: ${r.reason}`)
      }
      const tokens = result.tokens
      if (tokens.changed.length > 0) {
        console.log(
          `Design tokens ${dryRunTense ? 'that would change' : 'changed'}: ${tokens.changed.join(', ')}`
        )
      }
      for (const c of tokens.conflicts) {
        console.log(chalk.yellow(`  token conflict ${c.path} (${c.file}): ${c.reason}`))
      }
      for (const w of tokens.warnings) {
        console.log(chalk.yellow(`  token warning ${w.code}: ${w.message}`))
      }
      if (tokens.error) console.log(chalk.yellow(`  tokens: ${tokens.error}`))
    }
    const summaryLine = (dry = false) => {
      // A skip whose item prepare refused is counted only as refused: it has no summary entry.
      const skipped = result.summary.filter((s) => s.resolution === 'skip').length
      const unresolved = decided.unresolved.length
      const refused = result.refused.length
      const n = (r: string) => result.summary.filter((s) => s.resolution === r).length
      console.log(
        dry
          ? `Would bake ${n('bake')}, would clear ${n('clear')} (queued for the next deploy), ` +
              `skipped ${skipped}, refused ${refused}, unresolved ${unresolved}.`
          : `Baked ${n('bake')}, cleared ${n('clear')} (queued for the next deploy), ` +
              `skipped ${skipped}, refused ${refused}, unresolved ${unresolved}.`
      )
      if (unresolved > 0) console.log(`Unresolved: ${decided.unresolved.join(', ')}`)
      if (unresolved > 0 || refused > 0) process.exitCode = 1
    }

    if (result.writes.length === 0) {
      const blocked = decided.unresolved.length > 0 || result.refused.length > 0
      console.log(blocked ? 'Nothing written.' : 'Nothing to bake.')
      fontReport()
      summaryLine(options.dryRun === true)
      return
    }

    if (options.dryRun) {
      console.log('Dry run: nothing was written.')
      if (dirty.length > 0) {
        console.log(
          chalk.yellow(
            `Warning: these files have uncommitted changes (a real run needs --force):\n  ${dirty.join('\n  ')}`
          )
        )
      }
      for (const rel of result.fonts) {
        console.log(`  would copy font ${rel} (${sourceOf(rel)})`)
      }
      const themeJsonWrite = result.writes.find((w) => w.relPath === 'theme.json')
      if (themeJsonWrite) {
        console.log(
          `  theme.json top-level keys touched: ${touchedKeys(themeJson, themeJsonWrite.content as string).join(', ') || 'none'}`
        )
      }
      for (const w of result.writes) {
        if (fontTargets.has(w.relPath)) continue
        const current = await readOrNull(path.join(cwd, w.relPath))
        const state = current === null ? 'new' : current === w.content ? 'unchanged' : 'changed'
        console.log(`  would write ${w.relPath} (${state})`)
      }
      for (const s of result.summary) {
        if (s.registered) console.log(`  would register ${s.key} in theme.json ${s.registered}`)
        if (s.inlinedMenus.length > 0) {
          console.log(`  ${s.key}: inlined menu(s) ${s.inlinedMenus.join(', ')}`)
        }
        for (const f of s.flags)
          console.log(`  flag ${s.key}: ${f.kind} database line ${f.line}: ${f.detail}`)
        if (s.resolution === 'bake' || s.resolution === 'clear') {
          console.log(`  would queue the ${environment} copy of ${s.key} for clearing at deploy`)
        }
        if (s.note) console.log(chalk.yellow(`  note ${s.key}: ${s.note}`))
      }
      fontReport()
      summaryLine(true)
      return
    }

    await applyWrites(cwd, result.writes)
    console.log(`Wrote ${result.writes.map((w) => w.relPath).join(', ')}`)
    if (result.fonts.length > 0) console.log(`Copied fonts: ${result.fonts.join(', ')}`)
    for (const s of result.summary) {
      for (const f of s.flags)
        console.log(`  flag ${s.key}: ${f.kind} database line ${f.line}: ${f.detail}`)
      if (s.note) console.log(chalk.yellow(`  note ${s.key}: ${s.note}`))
    }

    const written = new Set(result.writes.map((w) => norm(w.relPath)))
    try {
      const report = reviewTheme(cwd)
      const mine = report.findings.filter((f) => {
        if (!f.file) return false
        const rel = path.isAbsolute(f.file) ? path.relative(cwd, f.file) : f.file
        return written.has(norm(rel))
      })
      if (mine.length > 0) {
        console.log('Theme review findings in the written files:')
        for (const f of mine) {
          console.log(
            `  ${f.severity} ${f.ruleId}: ${f.message} (${f.file}${f.line ? `:${f.line}` : ''})`
          )
        }
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      console.log(chalk.yellow(`Could not review the written files: ${detail}`))
    }
    fontReport()
    summaryLine()
  } catch (error) {
    reportBakeError(error)
  }
}

export interface ClearBakedOptions {
  environment: string
  themeDir: string
  confirm: 'ask' | 'yes' | 'never'
  dryRun?: boolean
  verbose?: boolean
  /** Theme slug on the site (default: the theme directory's name). */
  theme?: string
  /** Use an environment from the global config even when its remotePath is not this theme's folder. */
  useGlobalConfig?: boolean
}

export interface ClearBakedDeps {
  readSite?: typeof readSite
  runClear?: typeof runClear
  committedAt?: (relPath: string) => Promise<string | null>
  inGit?: () => Promise<boolean>
  /** Asks the yes/no question when `confirm` is 'ask'. */
  ask?: (message: string) => Promise<boolean>
  /** Writes the updated manifest (default: an atomic write in the theme folder). */
  writeManifest?: (themeDir: string, manifest: BakeManifest) => Promise<void>
}

/**
 * The clear ran on the site but `.stratawp-bake.json` could not be updated. `keys` are the
 * entries to remove from the environment's pendingClear by hand.
 */
export class ClearManifestError extends BakeError {
  constructor(
    readonly environment: string,
    readonly keys: string[],
    detail: string
  ) {
    super(
      `The clear ran, but ${MANIFEST_FILE} could not be updated (${detail}). ` +
        `Remove these keys from environments.${environment}.pendingClear by hand, then commit it: ` +
        keys.join(', ')
    )
    this.name = 'ClearManifestError'
  }
}

export interface ClearBakedResult {
  cleared: number
  skipped: number
  failed: number
  /** Items ready to clear that were left alone: a dry run, `confirm: 'never'`, or a no. */
  waiting: number
  /** Set when no queued key was found on the site: those keys, all kept in the queue. */
  notFound?: string[]
}

const askYesNo = async (message: string): Promise<boolean> => {
  const r = await prompts({ type: 'confirm', name: 'v', message, initial: false })
  return r.v === true
}

const copies = (n: number) => `${n} database ${n === 1 ? 'copy' : 'copies'}`

/** What the clear does to the candidates, for the confirmation question. */
function clearEffects(ready: ClearCandidate[]): string {
  const styles = ready.some((c) => c.type === 'wp_global_styles')
  const posts = ready.some((c) => c.type !== 'wp_global_styles')
  if (posts && styles) return 'Templates and parts go to the trash; Global Styles is reset.'
  return styles ? 'Global Styles is reset.' : 'Templates and parts go to the trash.'
}

/** The record's content on one line, for the --verbose backup: compact JSON when it parses. */
function oneLine(content: string): string {
  try {
    return JSON.stringify(JSON.parse(content))
  } catch {
    return content.replace(/\s*[\r\n]+\s*/g, ' ')
  }
}

/** Writes the manifest through a temp file in the theme folder and a rename, so it is never half-written. */
async function writeManifestAtomic(themeDir: string, manifest: BakeManifest): Promise<void> {
  const target = path.join(themeDir, MANIFEST_FILE)
  const temp = path.join(themeDir, `${MANIFEST_FILE}.${process.pid}.${Date.now()}.tmp`)
  try {
    await fs.writeFile(temp, serializeManifest(manifest), 'utf8')
    await fs.rename(temp, target)
  } catch (error) {
    await fs.remove(temp).catch(() => {})
    throw error
  }
}

/**
 * Clears this environment's queued database copies after checking each one against a fresh read
 * of the site: template and part posts go to the trash, the Global Styles record is reset. Asks
 * first unless `confirm` is 'yes'; 'never' and `dryRun` only list. On the theme side only
 * `.stratawp-bake.json` is written: the cleared keys and the ones already gone leave the queue.
 */
export async function clearBaked(
  options: ClearBakedOptions,
  deps: ClearBakedDeps = {}
): Promise<ClearBakedResult> {
  const { environment, themeDir } = options
  const manifest = await readManifest(themeDir)
  const pending = manifest?.environments[environment]?.pendingClear ?? []
  if (!manifest || pending.length === 0) {
    console.log('Nothing to clear.')
    return { cleared: 0, skipped: 0, failed: 0, waiting: 0 }
  }

  const slug = options.theme ?? path.basename(themeDir)
  const env = await loadBakeEnvironment(themeDir, environment, {
    checkGlobalFallback: true,
    useGlobalConfig: options.useGlobalConfig,
  })
  const snapshot = await (deps.readSite ?? readSite)(env, slug)
  // Without `only`: the menu-refresh check needs the plan item of every pending key.
  const plan = await buildPlan({
    environment,
    themeDir,
    snapshot,
    manifest,
    committedAt: deps.committedAt ?? ((rel) => fileCommittedAt(themeDir, rel)),
    inGit: deps.inGit ?? (() => isGitRepo(themeDir)),
  })
  const check = await checkPendingClears({ environment, themeDir, snapshot, manifest, plan })
  const { ready, skipped, gone } = check

  if (ready.length > 0) {
    console.log(`Ready to clear on ${environment}:`)
    for (const c of ready) {
      const what = c.type === 'wp_global_styles' ? 'reset Global Styles' : 'move to the trash'
      console.log(`  ${c.key} (${what})`)
    }
  }
  if (skipped.length > 0) {
    console.log('Skipped:')
    for (const s of skipped) console.log(`  ${s.key}: ${s.reason}`)
  }

  const counts = { cleared: 0, skipped: skipped.length, failed: 0, waiting: 0 }
  // Every key gone usually means the wrong theme or site, not a cleared queue: keep the queue.
  if (gone.length > 0 && gone.length === new Set(pending.map((e) => e.key)).size) {
    console.log(
      chalk.yellow(
        `none of the queued items were found on the site for theme ${slug}; check --theme and the environment. ` +
          `If they really are gone (an interrupted clear, or a template reset in the Site Editor), remove these keys from ` +
          `environments.${environment}.pendingClear in ${MANIFEST_FILE} by hand, then commit it: ${gone.join(', ')}`
      )
    )
    return { ...counts, notFound: gone }
  }
  if (options.dryRun) {
    console.log('Dry run: nothing was cleared.')
    return { ...counts, waiting: ready.length }
  }
  if (options.confirm === 'never') return { ...counts, waiting: ready.length }
  if (ready.length > 0 && options.confirm === 'ask') {
    const yes = await (deps.ask ?? askYesNo)(
      `Clear ${copies(ready.length)} on ${environment}? ${clearEffects(ready)}`
    )
    if (!yes) {
      console.log('Not cleared.')
      return { ...counts, waiting: ready.length }
    }
  }

  const result =
    ready.length > 0
      ? await (deps.runClear ?? runClear)(env, slug, ready)
      : { cleared: [], failed: [] }
  // Print what was cleared before the manifest write, so a failed write never hides the post
  // IDs, the restore commands or the styles backup.
  for (const c of result.cleared) {
    if (c.action === 'reset') {
      console.log(`reset Global Styles (post ${c.postId})`)
      if (options.verbose && snapshot.globalStyles) {
        console.log(
          `previous Global Styles content (post ${c.postId}): ${oneLine(snapshot.globalStyles.content)}`
        )
      }
    } else {
      console.log(
        `trashed ${c.key} (post ${c.postId}) — restore with: wp eval 'wp_untrash_post( ${c.postId} ); wp_publish_post( ${c.postId} );'`
      )
    }
  }
  for (const f of result.failed) console.log(chalk.red(`failed ${f.key}: ${f.reason}`))

  const drop = [...result.cleared.map((c) => c.key), ...gone]
  if (drop.length > 0) {
    try {
      await (deps.writeManifest ?? writeManifestAtomic)(
        themeDir,
        clearedManifest(manifest, environment, drop)
      )
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new ClearManifestError(environment, drop, detail)
    }
    console.log('Commit .stratawp-bake.json.')
  }
  return { ...counts, cleared: result.cleared.length, failed: result.failed.length }
}

export interface BakeClearOptions {
  yes?: boolean
  dryRun?: boolean
  verbose?: boolean
  theme?: string
  useGlobalConfig?: boolean
}

export interface BakeClearDeps extends ClearBakedDeps {
  cwd?: string
  interactive?: boolean
}

/**
 * Clears the database copies bake queued for `environment`, from a theme directory. Asks first
 * with a TTY; without one it needs --yes, and otherwise lists the items and exits 1.
 */
export async function bakeClearCommand(
  environment: string,
  options: BakeClearOptions,
  deps: BakeClearDeps = {}
): Promise<void> {
  const cwd = deps.cwd ?? process.cwd()
  try {
    await assertThemeDir(cwd)
    const interactive = deps.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY)
    const confirm = options.yes ? 'yes' : interactive ? 'ask' : 'never'
    const result = await clearBaked(
      {
        environment,
        themeDir: cwd,
        confirm,
        dryRun: options.dryRun === true,
        verbose: options.verbose === true,
        theme: options.theme,
        useGlobalConfig: options.useGlobalConfig === true,
      },
      deps
    )
    if (confirm === 'never' && !options.dryRun && result.waiting > 0) {
      console.log('Not cleared: run with --yes to clear without a prompt.')
      process.exitCode = 1
    }
    if (result.cleared > 0) {
      console.log(`Flush any page cache on ${environment} so visitors get the theme files.`)
    }
    if (result.failed > 0 || (result.notFound?.length ?? 0) > 0) process.exitCode = 1
  } catch (error) {
    reportBakeError(error)
  }
}
