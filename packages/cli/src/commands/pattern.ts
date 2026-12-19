/**
 * Block pattern generation command
 */
import path from 'path'
import chalk from 'chalk'
import fs from 'fs-extra'
import { slugify } from '../utils/validation'
import { createFileWithSpinner, ensureDir } from '../utils/filesystem'
import { generatePattern } from '../generators/pattern'
import type { GenerateResult } from '../generators/types'
import { patternNamespace } from '../bake/patterns'
import { themeBlockNamespace } from './block'

interface PatternOptions {
  category?: string
  blockTypes?: string
  /** Commander gives the raw `--inserter <value>` string. */
  inserter?: string
  force?: boolean
}

/** Splits a comma-separated option value into trimmed, non-empty items. */
export function listOption(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

/** `--inserter false|no|0` hides the pattern; `true|yes|1` (or no flag) keeps it. */
export function parseInserter(value: string | undefined): boolean | undefined {
  if (value === undefined) return true
  const normalized = value.trim().toLowerCase()
  if (['false', 'no', '0'].includes(normalized)) return false
  if (['true', 'yes', '1'].includes(normalized)) return true
  return undefined
}

export async function patternCommand(name: string, options: PatternOptions): Promise<void> {
  console.log(chalk.cyan('\n⚒️  Creating Block Pattern\n'))

  const slug = slugify(name)
  if (!slug) {
    console.error(chalk.red('✖ Pattern name must contain letters or numbers'))
    process.exit(1)
  }
  if (slug.length > 50) {
    console.error(chalk.red('✖ Pattern name is too long (max 50 characters)'))
    process.exit(1)
  }

  const inserter = parseInserter(options.inserter)
  if (inserter === undefined) {
    console.error(chalk.red(`✖ --inserter must be true or false, not "${options.inserter}"`))
    process.exit(1)
  }

  const cwd = process.cwd()
  const patternPath = path.join(cwd, 'patterns', `${slug}.php`)
  if ((await fs.pathExists(patternPath)) && !options.force) {
    console.error(
      chalk.red(`✖ Pattern "patterns/${slug}.php" already exists. Pass --force to replace it.`)
    )
    process.exit(1)
  }

  // Pattern slugs and gettext calls use the theme's text domain, as theme review expects.
  const textDomain = await patternNamespace(cwd, await themeBlockNamespace(cwd))

  let result: GenerateResult
  try {
    result = generatePattern({
      name,
      textDomain,
      categories: listOption(options.category),
      blockTypes: listOption(options.blockTypes),
      inserter,
    })
  } catch (error) {
    console.error(chalk.red(`✖ ${(error as Error).message}`))
    process.exit(1)
  }

  await ensureDir(path.join(cwd, 'patterns'))
  for (const file of result.files) {
    await createFileWithSpinner(path.join(cwd, file.path), file.content, `Creating ${file.path}`)
  }

  console.log(chalk.green('\n✓ Pattern created successfully!\n'))
  for (const msg of result.messages) {
    console.log(chalk.dim(`  ${msg}`))
  }
  console.log()
}
