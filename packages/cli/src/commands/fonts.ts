import chalk from 'chalk'
import { addGoogleFont } from '../fonts/add'
import type { FontsAddDeps } from '../fonts/add'
import { GENERIC_FALLBACKS, parseFontRequest } from '../fonts/google'

export interface FontsAddOptions {
  /** Comma-separated weights (default 400,700). */
  weights?: string
  /** Comma-separated styles: normal, italic (default normal). */
  styles?: string
  /** Comma-separated Google subsets (default latin). */
  subsets?: string
  /** Generic family after the font in the preset stack (default: from its google/fonts category). */
  fallback?: string
  /** Replace existing font or licence files with different bytes. */
  force?: boolean
}

/**
 * `stratawp fonts:add <family>`: self-host a Google Fonts family. The woff2 files and the
 * family's licence go to assets/fonts, and the family with its `fontFace` entries goes to
 * theme.json, or to the design tokens when the theme has `tokens/`.
 */
export async function fontsAddCommand(
  family: string,
  options: FontsAddOptions = {},
  deps: FontsAddDeps & { cwd?: string } = {}
): Promise<void> {
  const cwd = deps.cwd ?? process.cwd()
  const { fallback } = options
  try {
    if (fallback !== undefined && !(GENERIC_FALLBACKS as readonly string[]).includes(fallback)) {
      throw new Error(`--fallback must be one of ${GENERIC_FALLBACKS.join(', ')}.`)
    }
    const request = parseFontRequest(family, options)
    const result = await addGoogleFont(cwd, request, { fallback, force: options.force }, deps)
    for (const file of result.written) console.log(chalk.green(`✔ wrote ${file}`))
    for (const file of result.unchanged) console.log(chalk.gray(`  unchanged ${file}`))
    if (result.licence) console.log(chalk.gray(`  licence from ${result.licence}`))
    if (result.categoryFallback) {
      const { fallback: generic, category } = result.categoryFallback
      console.log(chalk.gray(`  fallback ${generic} (google/fonts category ${category})`))
    }
    for (const warning of result.warnings) console.warn(chalk.yellow(`⚠ ${warning}`))
    if (result.written.length === 0) {
      console.log(chalk.gray(`${request.family} is already in the theme; nothing changed.`))
    }
  } catch (error) {
    console.error(chalk.red(`✖ ${(error as Error).message}`))
    process.exitCode = 1
  }
}
