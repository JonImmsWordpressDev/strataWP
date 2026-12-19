/**
 * Update Command
 *
 * Check for and apply updates to @stratawp/* packages.
 */

import chalk from 'chalk'
import ora from 'ora'
import prompts from 'prompts'
import { execa } from 'execa'
import {
  checkPackageUpdates,
  installedVersion,
  updateCommands,
  updateOutcomes,
  type PackageVersion,
  type UpdateCheckResult,
} from '../utils/update-checker'

interface UpdateOptions {
  check?: boolean // --check: Only check, don't apply
  force?: boolean // --force: Skip confirmations
}

/**
 * Display a table of package versions
 */
function displayVersionTable(result: UpdateCheckResult): void {
  // Calculate column widths
  const nameWidth = Math.max('Package'.length, ...result.packages.map((p) => p.name.length))
  const currentWidth = Math.max('Current'.length, ...result.packages.map((p) => p.current.length))
  const latestWidth = Math.max('Latest'.length, ...result.packages.map((p) => p.latest.length))
  const statusWidth = 'Update available'.length

  // Print header
  console.log()
  console.log(
    chalk.bold(
      'Package'.padEnd(nameWidth) +
        '  ' +
        'Current'.padEnd(currentWidth) +
        '  ' +
        'Latest'.padEnd(latestWidth) +
        '  ' +
        'Status'
    )
  )
  console.log('-'.repeat(nameWidth + currentWidth + latestWidth + statusWidth + 8))

  // Print packages
  for (const pkg of result.packages) {
    const statusColor = pkg.hasUpdate ? chalk.yellow : chalk.green
    const status = pkg.hasUpdate ? 'Update available' : 'Up to date'

    console.log(
      pkg.name.padEnd(nameWidth) +
        '  ' +
        pkg.current.padEnd(currentWidth) +
        '  ' +
        (pkg.hasUpdate ? chalk.green(pkg.latest) : pkg.latest).padEnd(
          latestWidth + (pkg.hasUpdate ? 10 : 0)
        ) +
        '  ' +
        statusColor(status)
    )
  }
  console.log()
}

/**
 * Get packages that need updates
 */
function getUpdatablePackages(result: UpdateCheckResult): PackageVersion[] {
  return result.packages.filter((p) => p.hasUpdate)
}

/**
 * Move each package to `^<latest>` with `pnpm add` (which rewrites the range in package.json,
 * so 0.x minors and majors are crossed too), then report every package's installed version
 * before and after. Returns false, and the command exits 1, when the install fails or any
 * package did not reach the version the check reported.
 */
async function updatePackages(packages: PackageVersion[]): Promise<boolean> {
  const cwd = process.cwd()
  const spinner = ora('Updating packages...').start()
  let installError: string | null = null

  for (const args of updateCommands(packages)) {
    try {
      await execa('pnpm', args, { cwd, stdio: 'pipe' })
    } catch (error) {
      installError = error instanceof Error ? error.message : String(error)
      break
    }
  }

  const installedAfter = Object.fromEntries(
    packages.map((p) => [p.name, installedVersion(p.name, cwd)])
  )
  const outcomes = updateOutcomes(packages, installedAfter)
  const failed = outcomes.filter((o) => !o.ok)

  if (installError === null && failed.length === 0) {
    spinner.succeed(
      chalk.green(`Updated ${packages.length} package${packages.length > 1 ? 's' : ''}:`)
    )
  } else {
    spinner.fail(
      installError !== null
        ? 'Failed to update packages'
        : `${failed.length} of ${packages.length} package${packages.length > 1 ? 's' : ''} did not update`
    )
  }

  for (const o of outcomes) {
    const line = `  ${o.name}: ${o.before} -> ${o.after ?? 'not installed'}`
    console.log(o.ok ? line : chalk.red(`${line} (expected ${o.expected})`))
  }
  if (installError !== null) {
    console.error(chalk.red(installError))
  }

  return installError === null && failed.length === 0
}

/**
 * Main update command handler
 */
export async function updateCommand(options: UpdateOptions): Promise<void> {
  const spinner = ora('Checking for StrataWP updates...').start()

  try {
    const result = await checkPackageUpdates()

    if (result.packages.length === 0) {
      spinner.info('No @stratawp/* packages found in this project.')
      console.log(chalk.dim('\nMake sure you are in a StrataWP theme directory.'))
      return
    }

    spinner.stop()
    displayVersionTable(result)

    // If check-only mode, just show the summary and exit
    if (options.check) {
      if (result.hasUpdates) {
        console.log(
          chalk.cyan(
            `${result.updatesCount} update${result.updatesCount > 1 ? 's' : ''} available. Run \`stratawp update\` to apply.`
          )
        )
      } else {
        console.log(chalk.green('All packages are up to date.'))
      }
      return
    }

    // No updates available
    if (!result.hasUpdates) {
      console.log(chalk.green('All packages are up to date.'))
      return
    }

    const updatablePackages = getUpdatablePackages(result)

    // Force mode - update all packages without prompting
    if (options.force) {
      console.log(chalk.cyan('Updating all packages...'))
      if (!(await updatePackages(updatablePackages))) {
        process.exitCode = 1
      }
      return
    }

    // Interactive mode - let user select packages
    console.log(chalk.cyan('Updates available:\n'))
    for (const pkg of updatablePackages) {
      console.log(`  ${chalk.bold(pkg.name)}: ${pkg.current} -> ${chalk.green(pkg.latest)}`)
    }
    console.log()

    const { selectedPackages } = await prompts({
      type: 'multiselect',
      name: 'selectedPackages',
      message: 'Select packages to update',
      choices: updatablePackages.map((pkg) => ({
        title: `${pkg.name} (${pkg.current} -> ${pkg.latest})`,
        value: pkg.name,
        selected: true,
      })),
      hint: '- Space to toggle, Enter to submit',
    })

    if (!selectedPackages || selectedPackages.length === 0) {
      console.log(chalk.yellow('\nNo packages selected. Update cancelled.'))
      return
    }

    const selected = updatablePackages.filter((p) => selectedPackages.includes(p.name))
    if (!(await updatePackages(selected))) {
      process.exitCode = 1
    }
  } catch (error) {
    spinner.fail('Failed to check for updates')
    if (error instanceof Error) {
      console.error(chalk.red(error.message))
    }
    process.exitCode = 1
  }
}
