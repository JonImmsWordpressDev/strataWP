import chalk from 'chalk'
import fs from 'fs-extra'
import path from 'path'
import prompts from 'prompts'
import { reviewTheme } from '@stratawp/theme-review'
import {
  BakeError,
  MANIFEST_FILE,
  STYLES_LATER_MESSAGE,
  applyWrites,
  buildPlan,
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
  assertThemeDir,
} from '../bake'
import type { Ask, Asker, OnlyKind, PlanItem, SiteSnapshot } from '../bake'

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

const VALID_ONLY = ['templates', 'parts', 'styles'] as const

function parseOnly(value: string | undefined): OnlyKind[] | undefined {
  if (!value) return undefined
  const parts = value
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  for (const part of parts) {
    if (part === 'fonts') throw new BakeError('fonts arrive in a later bake phase')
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
  return { plan, snapshot, manifest }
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
    const { plan } = await loadPlan(environment, options, deps, cwd, only)
    console.log(options.json ? JSON.stringify(plan, null, 2) : formatPlanText(plan))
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

function showBothFor(
  snapshot: SiteSnapshot,
  environment: string,
  cwd: string
): (item: PlanItem) => Promise<void> {
  return async (item) => {
    const site = snapshot.templates.find(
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

const norm = (p: string) => path.posix.normalize(p.split(path.sep).join('/')).replace(/^\.\//, '')

function parseBakeOnly(value: string | undefined): OnlyKind[] | undefined {
  if (value) {
    const parts = value.split(',').map((p) => p.trim())
    if (parts.includes('styles') || parts.includes('fonts')) {
      throw new BakeError(`${STYLES_LATER_MESSAGE}; --only accepts templates and parts.`)
    }
  }
  return parseOnly(value)
}

/**
 * Bakes Site Editor templates and parts into theme files. Reads the site, never writes to it:
 * database copies that were baked or cleared are only queued in the manifest for a later deploy.
 */
export async function bakeCommand(
  environment: string,
  options: BakeOptions,
  deps: BakeDeps = {}
): Promise<void> {
  const cwd = deps.cwd ?? process.cwd()
  try {
    const only = parseBakeOnly(options.only)
    const { plan, snapshot, manifest } = await loadPlan(environment, options, deps, cwd, only)
    console.log(formatPlanText(plan))
    if (plan.items.some((i) => i.kind === 'styles'))
      console.log(`${STYLES_LATER_MESSAGE}; skipped.`)

    const decided = await decideResolutions(
      plan,
      {
        yesToSafe: options.yesToSafe === true,
        acceptSuggested: options.acceptSuggested === true,
        interactive: deps.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY),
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
    const result = prepareBake({
      plan: plan,
      snapshot,
      themeJson,
      files,
      manifest,
      decisions: decided.decisions,
      now: (deps.now ?? (() => new Date().toISOString()))(),
      // No font is fetched yet: every font family that needs a copy is left out of theme.json.
      fonts: {
        plan: { families: [], copies: [], unused: [], flags: [], themeSources: [] },
        bytes: new Map(),
      },
      existingFonts: new Map(),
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
      for (const w of result.writes) {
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
      summaryLine(true)
      return
    }

    await applyWrites(cwd, result.writes)
    console.log(`Wrote ${result.writes.map((w) => w.relPath).join(', ')}`)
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
    summaryLine()
  } catch (error) {
    reportBakeError(error)
  }
}
