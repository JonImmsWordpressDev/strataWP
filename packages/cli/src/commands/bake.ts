import chalk from 'chalk'
import path from 'path'
import {
  BakeError,
  buildPlan,
  fileCommittedAt,
  isGitRepo,
  formatPlanText,
  loadBakeEnvironment,
  readManifest,
  readSite,
  assertThemeDir,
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
