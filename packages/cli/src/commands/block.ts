import chalk from 'chalk'
import ora from 'ora'
import fs from 'fs-extra'
import path from 'path'
import { generateBlock, toBlockNamespace } from '../generators/block'

interface BlockOptions {
  category: string
  styleFramework?: 'none' | 'tailwind' | 'unocss'
  interactive?: boolean
  js?: boolean
  static?: boolean
  viewScript?: boolean
  phpOnly?: boolean
  attr?: string[]
  /** Overwrite a block that already exists. */
  force?: boolean
}

export async function blockCommand(name: string, options: BlockOptions) {
  console.log(chalk.bold.cyan('⚒️  Creating Block\n'))
  console.log(chalk.dim(`Name: ${name}`))
  console.log(chalk.dim(`Category: ${options.category}\n`))

  const spinner = ora('Generating block...').start()

  try {
    const cwd = process.cwd()

    const namespace = await themeBlockNamespace(cwd)

    // Generate via pure core
    const result = generateBlock({
      name,
      namespace,
      category: options.category,
      styleFramework: options.styleFramework ?? 'none',
      interactive: options.interactive === true,
      js: options.js === true,
      static: options.static === true,
      viewScript: options.viewScript === true,
      phpOnly: options.phpOnly === true,
      attributes: options.attr ?? [],
    })

    // Never replace an existing block unless asked: the generated stub would
    // overwrite its edit, render and style files.
    const blockDir = result.files[0]?.path.split('/').slice(0, 3).join('/')
    if (!options.force && blockDir && (await fs.pathExists(path.join(cwd, blockDir)))) {
      spinner.fail(chalk.red(`Block "${name}" already exists in ${blockDir}`))
      console.error(
        chalk.dim('Nothing was written. Choose another name, or pass --force to replace it.')
      )
      process.exitCode = 1
      return
    }

    // Write files
    for (const file of result.files) {
      const fullPath = path.join(cwd, file.path)
      await fs.ensureDir(path.dirname(fullPath))
      await fs.writeFile(fullPath, file.content)
    }

    spinner.succeed(chalk.green(`Block "${name}" created!`))

    console.log()
    console.log(chalk.cyan('📁 Files created:'))
    for (const file of result.files) {
      console.log(chalk.dim(`  ${file.path}`))
    }
    // result.messages[0] is the summary line already shown by spinner.
    // Remaining entries are file paths, already printed above — no-op here.
    if (options.phpOnly) {
      console.log()
      console.log(
        chalk.yellow(
          'PHP-only blocks need WordPress 7.0 or later: older versions register the block on the server but the editor cannot insert it.'
        )
      )
    }
    console.log()
  } catch (error) {
    spinner.fail('Failed to create block')
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}

/**
 * The block namespace for the theme in `cwd`, from one source in this order: the
 * `Text Domain` in style.css (what the theme's own blocks and translations use),
 * then the package.json name without its npm scope, then the folder name. Each
 * is cleaned into a valid namespace; the folder name is the last resort.
 */
export async function themeBlockNamespace(cwd: string): Promise<string> {
  const styleCss = path.join(cwd, 'style.css')
  if (await fs.pathExists(styleCss)) {
    const domain = (await fs.readFile(styleCss, 'utf8')).match(/^[ \t/*#@]*Text Domain:\s*(.+)$/im)
    const fromDomain = toBlockNamespace(domain?.[1].trim())
    if (fromDomain) return fromDomain
  }
  try {
    const fromPackage = toBlockNamespace((await fs.readJson(path.join(cwd, 'package.json'))).name)
    if (fromPackage) return fromPackage
  } catch {
    // No or unreadable package.json: fall through to the folder name.
  }
  return toBlockNamespace(path.basename(cwd)) ?? 'theme'
}
