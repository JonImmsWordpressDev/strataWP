import path from 'node:path'
import chalk from 'chalk'
import { runTokens } from '../tokens/files'
import { CONTRAST_OPT_OUT, contrastFailures, contrastMode } from '../tokens/checks'
import type { TokenDiagnostic } from '../tokens/dtcg'

export interface TokensCommandOptions {
  /** Token folder (default tokens). */
  tokens?: string
  /** theme.json path (default theme.json). */
  themeJson?: string
  /** CSS output (default dist/tokens.css); false with --no-css. */
  css?: string | boolean
  /** Report what would change; write nothing; exit 1 when theme.json is out of date. */
  check?: boolean
  /** Exit 1 on warnings (contrast, core slugs) as well as errors. */
  strict?: boolean
}

export interface TokensCommandDeps {
  cwd?: string
  /** Environment that decides the contrast gate (CI, STRATAWP_CONTRAST). Default process.env. */
  env?: NodeJS.ProcessEnv
}

export const DEFAULT_TOKENS_CSS = 'dist/tokens.css'

function describe(diagnostic: TokenDiagnostic): string {
  return diagnostic.file ? `${diagnostic.file}: ${diagnostic.message}` : diagnostic.message
}

/**
 * `stratawp tokens`: generate the theme.json presets that `tokens/*.json` (W3C DTCG) define,
 * and their CSS custom properties, then report contrast pairs below WCAG AA and slugs that
 * WordPress would drop.
 */
export async function tokensCommand(
  options: TokensCommandOptions = {},
  deps: TokensCommandDeps = {}
): Promise<void> {
  const cwd = deps.cwd ?? process.cwd()
  const tokensDir = options.tokens ?? 'tokens'
  const css =
    options.css === false
      ? false
      : typeof options.css === 'string'
        ? options.css
        : DEFAULT_TOKENS_CSS

  let result: ReturnType<typeof runTokens>
  try {
    result = runTokens({
      themeDir: cwd,
      tokensDir,
      themeJson: options.themeJson ?? 'theme.json',
      css,
      check: options.check,
    })
  } catch (error) {
    console.error(chalk.red((error as Error).message))
    process.exitCode = 1
    return
  }

  if (result.missing) {
    console.error(chalk.red(`No ${tokensDir}/ folder in ${cwd}. Run this from a theme directory.`))
    process.exitCode = 1
    return
  }
  if (result.files.length === 0) {
    console.error(chalk.red(`No token files (*.json) in ${path.join(cwd, tokensDir)}.`))
    process.exitCode = 1
    return
  }

  const errors = result.diagnostics.filter((d) => d.level === 'error')
  const warnings = result.diagnostics.filter((d) => d.level === 'warning')
  for (const error of errors) console.error(chalk.red(`✖ ${describe(error)}`))
  for (const warning of warnings) console.warn(chalk.yellow(`⚠ ${describe(warning)}`))
  if (errors.length > 0) {
    console.error(chalk.red('Nothing written: fix the token errors above.'))
    process.exitCode = 1
    return
  }

  const count = `${result.files.length} file${result.files.length === 1 ? '' : 's'}`
  if (options.check) {
    if (result.changed.length > 0) {
      console.error(chalk.red(`theme.json is out of date with ${tokensDir}/:`))
      for (const key of result.changed) console.error(`  ${key}`)
      console.error('Run `stratawp tokens` to regenerate it.')
      process.exitCode = 1
    } else {
      console.log(chalk.green(`theme.json matches ${tokensDir}/ (${count}).`))
    }
  } else if (result.written.length > 0) {
    for (const key of result.changed) console.log(`  updated ${key}`)
    console.log(chalk.green(`Wrote ${result.written.join(', ')} from ${tokensDir}/ (${count}).`))
  } else {
    console.log(chalk.green(`theme.json already matches ${tokensDir}/ (${count}).`))
  }

  if (contrastMode(deps.env ?? process.env) === 'error' && contrastFailures(warnings).length > 0) {
    console.error(chalk.red(CONTRAST_OPT_OUT))
    process.exitCode = 1
  }
  if (options.strict && warnings.length > 0) process.exitCode = 1
}
