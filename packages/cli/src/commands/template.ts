/**
 * Template generation command
 */
import path from 'path'
import chalk from 'chalk'
import fs from 'fs-extra'
import { validateTemplateName } from '../utils/validation'
import { createFileWithSpinner, ensureDir } from '../utils/filesystem'
import { generateTemplate, templateSlug } from '../generators/template'
import type { TemplateType } from '../generators/template'
import type { GenerateResult } from '../generators/types'

interface TemplateOptions {
  type: TemplateType
  description?: string
}

export async function templateCommand(name: string, options: TemplateOptions): Promise<void> {
  console.log(chalk.cyan('\n⚒️  Creating WordPress Template\n'))

  // Validate name
  const validation = validateTemplateName(name)
  if (!validation.valid) {
    console.error(chalk.red(`✖ ${validation.error}`))
    process.exit(1)
  }

  // Generate slug for exists-check
  const slug = templateSlug(name)
  const cwd = process.cwd()
  const templatesDir = path.join(cwd, 'templates')
  const templatePath = path.join(templatesDir, `${slug}.html`)

  // Check if template already exists
  if (await fs.pathExists(templatePath)) {
    console.error(chalk.red(`✖ Template "${slug}" already exists`))
    process.exit(1)
  }

  // Read theme.json so a template editors choose can be registered in customTemplates
  const themeJsonPath = path.join(cwd, 'theme.json')
  const themeJson = (await fs.pathExists(themeJsonPath))
    ? await fs.readFile(themeJsonPath, 'utf8')
    : undefined

  // Generate content via pure core
  let result: GenerateResult
  try {
    result = generateTemplate({
      name,
      type: options.type,
      description: options.description,
      themeJson,
    })
  } catch (error) {
    console.error(chalk.red(`✖ ${(error as Error).message}`))
    process.exit(1)
  }

  // Create templates directory if it doesn't exist
  await ensureDir(templatesDir)

  // Write files
  for (const file of result.files) {
    await createFileWithSpinner(
      path.join(cwd, file.path),
      file.content,
      file.path === 'theme.json'
        ? 'Registering the template in theme.json'
        : `Creating ${slug}.html template`
    )
  }

  // Success message
  console.log(chalk.green('\n✓ Template created successfully!\n'))
  for (const msg of result.messages) {
    console.log(chalk.dim(`  ${msg}`))
  }
  console.log()
}
