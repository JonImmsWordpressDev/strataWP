/**
 * Design token source step
 *
 * Generates the theme.json presets that the theme's W3C DTCG token files define
 * (`tokens/*.json`): the palette, font sizes, font families and spacing sizes. Runs
 * when the build or dev server starts, and again in dev when a token file changes.
 * Only those preset lists are rewritten; every other byte of theme.json is kept.
 * Contrast pairs below WCAG AA and slugs WordPress would drop are reported as warnings;
 * contrast failures fail a build in CI unless STRATAWP_CONTRAST=warn.
 */
import type { Logger, Plugin } from 'vite'
import path from 'path'
import fs from 'fs'
import { CONTRAST_OPT_OUT, contrastFailures, contrastMode, runTokens } from '@stratawp/cli/tokens'
import type { TokenDiagnostic, TokenRunResult } from '@stratawp/cli/tokens'

export interface TokenSourceOptions {
  /** Token folder, relative to the Vite root. */
  dir: string
  /** theme.json, relative to the Vite root. */
  themeJson: string
}

interface Reporter {
  warn(message: string): void
  error(message: string): void
  info(message: string): void
}

const PREFIX = 'tokens:'

function describe(d: TokenDiagnostic): string {
  return `${PREFIX} ${d.file ? `${d.file}: ` : ''}${d.message}`
}

/**
 * Run the generator once and report the result. Returns the run, or null when there was
 * nothing to do (no token folder, no theme.json).
 */
export function generateThemeTokens(
  root: string,
  options: TokenSourceOptions,
  report: Reporter
): TokenRunResult | null {
  if (!fs.existsSync(path.resolve(root, options.dir))) {
    report.warn(`${PREFIX} ${options.dir}/ not found, theme.json presets not generated`)
    return null
  }
  let result: TokenRunResult
  try {
    result = runTokens({ themeDir: root, tokensDir: options.dir, themeJson: options.themeJson })
  } catch (error) {
    report.warn(`${PREFIX} ${(error as Error).message}`)
    return null
  }
  const errors = result.diagnostics.filter((d) => d.level === 'error')
  for (const warning of result.diagnostics.filter((d) => d.level === 'warning')) {
    report.warn(describe(warning))
  }
  if (errors.length > 0) {
    report.error(
      `${errors.map(describe).join('\n')}\n${PREFIX} theme.json not updated: fix the token errors`
    )
    return result
  }
  if (result.changed.length > 0) {
    report.info(`${PREFIX} updated ${result.changed.join(', ')} in ${options.themeJson}`)
  }
  return result
}

/**
 * The error that fails a build for contrast below WCAG AA, or null when the build passes:
 * there are no failures, or the gate is off (outside CI, or STRATAWP_CONTRAST=warn).
 */
export function contrastGateError(
  result: TokenRunResult | null,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const failures = contrastFailures(result?.diagnostics ?? [])
  if (failures.length === 0 || contrastMode(env) !== 'error') return null
  return `${failures.map(describe).join('\n')}\n${PREFIX} ${CONTRAST_OPT_OUT}`
}

export function strataWPTokenSource(options: TokenSourceOptions): Plugin {
  let root = process.cwd()
  let logger: Logger | undefined
  let isBuild = true

  return {
    name: 'stratawp:tokens-source',
    enforce: 'pre',

    configResolved(config) {
      root = config.root
      logger = config.logger
      isBuild = config.command === 'build'
    },

    buildStart() {
      const result = generateThemeTokens(root, options, {
        warn: (message) => this.warn(message),
        // A broken token file fails a build; the dev server keeps running.
        error: (message) => (isBuild ? this.error(message) : this.warn(message)),
        info: (message) => logger?.info(message),
      })
      for (const file of result?.files ?? []) this.addWatchFile(path.resolve(root, file))
      const gate = isBuild ? contrastGateError(result) : null
      if (gate) this.error(gate)
    },

    configureServer(server) {
      const dir = path.resolve(root, options.dir)
      server.watcher.add(dir)
      const regenerate = (file: string) => {
        if (!file.startsWith(dir + path.sep) || !file.endsWith('.json')) return
        generateThemeTokens(root, options, {
          warn: (message) => server.config.logger.warn(message),
          error: (message) => server.config.logger.error(message),
          info: (message) => server.config.logger.info(message),
        })
      }
      server.watcher.on('add', regenerate)
      server.watcher.on('change', regenerate)
      server.watcher.on('unlink', regenerate)
    },
  }
}
