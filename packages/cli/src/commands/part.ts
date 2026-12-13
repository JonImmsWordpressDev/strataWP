/**
 * Template part generation command
 */
import path from 'path'
import chalk from 'chalk'
import fs from 'fs-extra'
import { validatePartName, slugify } from '../utils/validation'
import { createFileWithSpinner, ensureDir } from '../utils/filesystem'
import { generatePart } from '../generators/part'
import type { PartType } from '../generators/part'
import type { GenerateResult } from '../generators/types'

interface PartOptions {
  type: PartType
}

const PART_TYPES: PartType[] = ['header', 'footer', 'sidebar', 'content', 'custom']

export async function partCommand(name: string, options: PartOptions): Promise<void> {
  console.log(chalk.cyan('\n⚒️  Creating Template Part\n'))

  // Validate name
  const validation = validatePartName(name)
  if (!validation.valid) {
    console.error(chalk.red(`✖ ${validation.error}`))
    process.exit(1)
  }

  if (!PART_TYPES.includes(options.type)) {
    console.error(
      chalk.red(`✖ Unknown part type "${options.type}". Use one of: ${PART_TYPES.join(', ')}`)
    )
    process.exit(1)
  }

  // Generate slug for exists-check
  const slug = slugify(name)
  const cwd = process.cwd()
  const partsDir = path.join(cwd, 'parts')
  const partPath = path.join(partsDir, `${slug}.html`)

  // Check if part already exists
  if (await fs.pathExists(partPath)) {
    console.error(chalk.red(`✖ Template part "${slug}.html" already exists`))
    process.exit(1)
  }

  // Read theme.json so the part can be registered in templateParts
  const themeJsonPath = path.join(cwd, 'theme.json')
  const themeJson = (await fs.pathExists(themeJsonPath))
    ? await fs.readFile(themeJsonPath, 'utf8')
    : undefined

  // Generate content via pure core
  let result: GenerateResult
  try {
    result = generatePart({ name, type: options.type, themeJson })
  } catch (error) {
    console.error(chalk.red(`✖ ${(error as Error).message}`))
    process.exit(1)
  }

  // Create parts directory if it doesn't exist
  await ensureDir(partsDir)

  // Write files
  for (const file of result.files) {
    await createFileWithSpinner(
      path.join(cwd, file.path),
      file.content,
      file.path === 'theme.json'
        ? 'Registering the part in theme.json'
        : `Creating ${slug}.html template part`
    )
  }

  // Success message
  console.log(chalk.green('\n✓ Template part created successfully!\n'))
  for (const msg of result.messages) {
    console.log(chalk.dim(`  ${msg}`))
  }
  console.log()
}
