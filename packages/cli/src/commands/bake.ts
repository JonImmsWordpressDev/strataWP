import chalk from 'chalk'
import fs from 'fs-extra'
import path from 'path'
import {
  BakeError,
  buildPlan,
  fileCommittedAt,
  formatPlanText,
  loadBakeEnvironment,
  readManifest,
  readSite,
} from '../bake'
import type { OnlyKind } from '../bake'

export interface BakePlanOptions {
  only?: string
  json?: boolean
  theme?: string
}

export interface BakePlanDeps {
  readSite?: typeof readSite
  committedAt?: (relPath: string) => Promise<string | null>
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

async function assertThemeDir(cwd: string): Promise<void> {
  const hint =
    'Run bake from a theme directory (one with a style.css that has a Theme Name header).'
  if (await fs.pathExists(path.join(cwd, 'pnpm-workspace.yaml'))) {
    throw new BakeError(`${cwd} is a monorepo root, not a theme directory. ${hint}`)
  }
  const styleCss = path.join(cwd, 'style.css')
  const header = (await fs.pathExists(styleCss)) ? await fs.readFile(styleCss, 'utf8') : ''
  if (!/^[ \t/*#@]*Theme Name:/im.test(header)) {
    throw new BakeError(`${cwd} is not a theme directory. ${hint}`)
  }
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
    await assertThemeDir(cwd)
    const slug = options.theme ?? path.basename(cwd)
    const env = await loadBakeEnvironment(cwd, environment)
    const snapshot = await (deps.readSite ?? readSite)(env, slug)
    const manifest = await readManifest(cwd)
    const plan = await buildPlan({
      environment,
      themeDir: cwd,
      snapshot,
      manifest,
      only,
      committedAt: deps.committedAt ?? ((rel) => fileCommittedAt(cwd, rel)),
    })
    console.log(options.json ? JSON.stringify(plan, null, 2) : formatPlanText(plan))
  } catch (error) {
    if (error instanceof BakeError) {
      console.error(chalk.red(error.message))
      process.exitCode = 1
      return
    }
    throw error
  }
}
