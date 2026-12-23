/**
 * Design system setup command
 */
import path from 'path'
import chalk from 'chalk'
import fs from 'fs-extra'
import ora from 'ora'
import { execa } from 'execa'
import { createFileWithSpinner, readFile, writeFile } from '../utils/filesystem'

import {
  designSystemConfigFiles,
  designSystemPackages,
  type DesignSystemFramework,
} from '../design-system-files'

export { TAILWIND_PACKAGES, POSTCSS_CONFIG } from '../design-system-files'

type Framework = DesignSystemFramework

export async function designSystemCommand(framework: Framework): Promise<void> {
  console.log(chalk.cyan('\n⚒️  Setting up Design System\n'))

  if (framework !== 'tailwind' && framework !== 'unocss') {
    console.error(chalk.red('✖ Invalid framework. Choose: tailwind or unocss'))
    process.exit(1)
  }

  const cwd = process.cwd()
  const packageManager = await detectPackageManager()

  // Step 1: Install dependencies
  await installDependencies(framework, packageManager)

  // Step 2: Create config file
  await createConfigFile(framework, cwd)

  // Step 3: Update vite.config.ts
  await updateViteConfig(framework, cwd)

  // Step 4: Create CSS entry file
  await createCSSEntry(framework, cwd)

  // Success message
  console.log(chalk.green('\n✓ Design system setup complete!\n'))
  console.log(chalk.cyan('  Next steps:'))
  console.log(chalk.dim(`  1. Import the CSS in src/js/main.ts:`))
  if (framework === 'unocss') console.log(chalk.dim(`     import 'virtual:uno.css'`))
  console.log(chalk.dim(`     import '../css/design-system.css'`))
  console.log(chalk.dim(`  2. Start using utility classes in your blocks`))
  console.log(
    chalk.dim(
      `  3. Customize ${framework === 'tailwind' ? 'tailwind' : 'uno'}.config.${framework === 'tailwind' ? 'js' : 'ts'} as needed\n`
    )
  )
}

async function detectPackageManager(): Promise<'npm' | 'pnpm' | 'yarn'> {
  const cwd = process.cwd()

  if (await fs.pathExists(path.join(cwd, 'pnpm-lock.yaml'))) {
    return 'pnpm'
  }
  if (await fs.pathExists(path.join(cwd, 'yarn.lock'))) {
    return 'yarn'
  }
  return 'npm'
}

async function installDependencies(framework: Framework, pm: string): Promise<void> {
  const spinner = ora('Installing dependencies...').start()

  try {
    const packages = designSystemPackages(framework)

    const installCmd = pm === 'yarn' ? 'add' : 'install'
    const devFlag = pm === 'yarn' ? '--dev' : '--save-dev'

    await execa(pm, [installCmd, devFlag, ...packages], {
      cwd: process.cwd(),
      stdio: 'pipe',
    })

    spinner.succeed(chalk.green('Dependencies installed'))
  } catch (error) {
    spinner.fail('Failed to install dependencies')
    console.error(error)
    process.exit(1)
  }
}

async function createConfigFile(framework: Framework, cwd: string): Promise<void> {
  for (const [file, content] of Object.entries(designSystemConfigFiles(framework))) {
    await createFileWithSpinner(path.join(cwd, file), content, `Creating ${file}`)
  }
}

/**
 * Turn the framework on in a theme's vite.config.ts: `designSystem` in the
 * strataWP() options, plus the UnoCSS plugin. Returns the config unchanged when
 * it is already set up, and null when it has to be edited by hand (no
 * strataWP() call, or `designSystem` set to another framework).
 */
export function patchViteConfig(config: string, framework: Framework): string | null {
  let next = config

  if (/\bdesignSystem\s*:/.test(next)) {
    if (!new RegExp(`framework:\\s*['"]${framework}['"]`).test(next)) return null
  } else {
    const call = /\bstrataWP\(\s*(\{|\))/.exec(next)
    if (!call) return null
    const options = `
      designSystem: {
        enabled: true,
        framework: '${framework}',
        wordpressPresets: true,
      },`
    const replacement = call[1] === '{' ? `strataWP({${options}` : `strataWP({${options}\n    })`
    next = next.slice(0, call.index) + replacement + next.slice(call.index + call[0].length)
  }

  if (framework === 'unocss') {
    if (!next.includes('unocss/vite')) next = `import UnoCSS from '@unocss/vite'\n${next}`
    if (!/\bUnoCSS\(/.test(next)) {
      next = next.replace(/\bstrataWP\(/, 'UnoCSS(),\n    strataWP(')
    }
  }

  return next
}

async function updateViteConfig(framework: Framework, cwd: string): Promise<void> {
  const spinner = ora('Updating vite.config.ts...').start()
  const viteConfigPath = path.join(cwd, 'vite.config.ts')

  try {
    const patched = patchViteConfig(await readFile(viteConfigPath), framework)
    if (patched === null) throw new Error('no place for the options')
    await writeFile(viteConfigPath, patched)
    spinner.succeed(chalk.green('Updated vite.config.ts'))
  } catch {
    spinner.fail('Could not update vite.config.ts')
    console.warn(
      chalk.yellow(
        `  Add this to the strataWP() options yourself:\n` +
          `    designSystem: { enabled: true, framework: '${framework}', wordpressPresets: true }`
      )
    )
    if (framework === 'unocss') {
      console.warn(
        chalk.yellow(`  and add UnoCSS() from '@unocss/vite' to plugins, before strataWP().`)
      )
    }
  }
}

async function createCSSEntry(framework: Framework, cwd: string): Promise<void> {
  const cssDir = path.join(cwd, 'src', 'css')
  const cssPath = path.join(cssDir, 'design-system.css')

  let content: string

  if (framework === 'tailwind') {
    content = `/**
 * Tailwind CSS Entry
 */
@import 'tailwindcss';
@config '../../tailwind.config.js';

/* Custom component styles */
@layer components {
  .btn {
    @apply px-4 py-2 rounded bg-wp-primary text-white hover:bg-wp-secondary transition;
  }
}
`
  } else {
    content = `/**
 * UnoCSS Entry
 *
 * UnoCSS generates styles on-demand, so this file mainly contains
 * custom CSS that isn't covered by utility classes.
 */

/* Custom component styles */
.btn {
  padding: 1rem 1.5rem;
  border-radius: 0.25rem;
  background-color: var(--wp--preset--color--primary);
  color: white;
  transition: background-color 0.2s;
}

.btn:hover {
  background-color: var(--wp--preset--color--secondary);
}
`
  }

  await createFileWithSpinner(cssPath, content, 'Creating design-system.css')
}
