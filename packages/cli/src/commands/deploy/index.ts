/**
 * Main Deployment Command
 * Orchestrates the deployment process
 */

import chalk from 'chalk'
import ora from 'ora'
import prompts from 'prompts'
import { execa } from 'execa'
import {
  DeployConfigManager,
  resolveDeployDefaults,
  unresolvedEnvRefusal,
} from '../../utils/deploy-config'
import type { EnvironmentConfig } from '../../utils/deploy-config'
import { FileFilter } from '../../utils/file-filter'
import { ManifestManager } from '../../utils/manifest'
import { computeBuildHash } from '../../utils/build-hash'
import { FTPDeployer } from '../../deployers/ftp'
import { SSHDeployer } from '../../deployers/ssh'
import {
  DEFAULT_KEEP_BACKUPS,
  orphanRemotePaths,
  type BaseDeployer,
  type PostDeployResult,
  type ValidationCheck,
} from '../../deployers/base'
import { SnapshotManager } from '@stratawp/sync'
import { readManifest } from '../../bake/manifest'
import { ClearManifestError, clearBaked } from '../bake'

export interface DeployOptions {
  build?: boolean
  dryRun?: boolean
  force?: boolean
  fresh?: boolean
  /** false when --no-backup is passed */
  backup?: boolean
  verbose?: boolean
  /** Clear the database copies bake queued for this environment without asking. */
  clearBaked?: boolean
  /** Use an environment from the global config even when its remotePath is not this theme's folder. */
  useGlobalConfig?: boolean
}

/** Test seams: the clear, the TTY check and the cache flush after a clear. */
export interface DeployDeps {
  clearBaked?: typeof clearBaked
  interactive?: boolean
  /** Flushes the WordPress cache on the environment; true when it worked. */
  flushCache?: (envConfig: EnvironmentConfig) => Promise<boolean>
}

/** The post-deploy cache flush, run again on its own connection. */
async function flushCacheAgain(envConfig: EnvironmentConfig): Promise<boolean> {
  const deployer = new SSHDeployer(envConfig)
  try {
    await deployer.connect()
    return await deployer.flushWordPressCache()
  } finally {
    await deployer.disconnect().catch(() => {})
  }
}

/** Deploy environment types bake can run `wp eval` through (over SSH). */
const BAKE_ENV_TYPES = ['ssh', 'sftp']

const copies = (n: number) => `${n} database ${n === 1 ? 'copy' : 'copies'}`

/** How many clears bake queued for `environment` in the theme's manifest; 0 when it can't tell. */
async function queuedClears(themeDir: string, environment: string): Promise<number> {
  try {
    const manifest = await readManifest(themeDir)
    return manifest?.environments[environment]?.pendingClear?.length ?? 0
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    console.log(chalk.yellow(`\nNot clearing baked database copies: ${detail}`))
    return 0
  }
}

/**
 * Clears (or, in a dry run, lists) the database copies bake queued for this environment. Called
 * only after a successful, validated deploy or in a dry run. Never throws and never fails the
 * deploy: a clear failure is reported as such.
 */
async function clearQueuedCopies(
  environment: string,
  envConfig: EnvironmentConfig,
  themeDir: string,
  options: DeployOptions,
  deps: DeployDeps
): Promise<void> {
  const envType = envConfig.type
  const queued = await queuedClears(themeDir, environment)
  if (queued === 0) return
  if (!BAKE_ENV_TYPES.includes(envType)) {
    console.log(
      chalk.yellow(
        `\n${copies(queued)} queued by bake not cleared: bake needs an ssh environment to run WP-CLI, and "${environment}" is ${envType}.`
      )
    )
    return
  }

  console.log(chalk.cyan('\nBaked database copies:\n'))
  const interactive = deps.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY)
  const confirm = options.clearBaked ? 'yes' : interactive ? 'ask' : 'never'
  try {
    const result = await (deps.clearBaked ?? clearBaked)({
      environment,
      themeDir,
      confirm,
      dryRun: options.dryRun === true,
      verbose: options.verbose === true,
      useGlobalConfig: options.useGlobalConfig === true,
    })
    if (!options.dryRun && confirm === 'never' && result.waiting > 0) {
      console.log(
        `${result.waiting === 1 ? '1 database copy is' : `${result.waiting} database copies are`} waiting to be cleared; run stratawp bake:clear ${environment} or deploy with --clear-baked.`
      )
    }
    if (result.failed > 0) {
      console.log(
        chalk.yellow(`${copies(result.failed)} could not be cleared; the deploy itself succeeded.`)
      )
    }
    // The cleared copies change how the site renders, after the post-deploy flush: flush again.
    if (result.cleared > 0 && envType === 'ssh' && envConfig.postDeploy?.clearCache !== false) {
      let flushed = false
      try {
        flushed = await (deps.flushCache ?? flushCacheAgain)(envConfig)
      } catch {
        flushed = false
      }
      console.log(
        flushed
          ? chalk.green('  ✓ WordPress cache flushed again after the clear')
          : chalk.yellow(
              '  Could not flush the WordPress cache after the clear; run wp cache flush on the site. The deploy itself succeeded.'
            )
      )
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    if (options.dryRun) {
      console.log(chalk.yellow(`Could not list the queued database copies: ${detail}`))
    } else if (error instanceof ClearManifestError) {
      // The clear ran: re-running bake:clear is not the fix, editing the manifest is.
      console.log(chalk.red(detail))
      console.log(
        chalk.yellow(
          'The deploy itself succeeded and the clear ran; only the manifest is out of date.'
        )
      )
    } else {
      console.log(chalk.red(`Clearing the baked database copies failed: ${detail}`))
      console.log(
        chalk.yellow(
          `The deploy itself succeeded. Run stratawp bake:clear ${environment} to try the clear again.`
        )
      )
    }
  }
}

async function getGitRef(): Promise<string | undefined> {
  try {
    const { execSync } = await import('child_process')
    return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim()
  } catch {
    return undefined
  }
}

async function getGitBranch(): Promise<string | undefined> {
  try {
    const { execSync } = await import('child_process')
    return execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim()
  } catch {
    return undefined
  }
}

/**
 * Display post-deploy action results
 */
function displayPostDeployResults(result: PostDeployResult): void {
  console.log(chalk.cyan('\n🔧 Post-Deploy Actions:\n'))

  if (result.cacheCleared) {
    console.log(chalk.green('  ✓ WordPress cache flushed'))
  }

  if (result.opcacheReset) {
    console.log(chalk.green('  ✓ PHP OPcache reset'))
  } else {
    console.log(chalk.dim('  ○ OPcache not available or reset skipped'))
  }

  if (result.backupsCleanedUp > 0) {
    console.log(chalk.green(`  ✓ Cleaned up ${result.backupsCleanedUp} old backup(s)`))
  }

  if (result.customCommands.length > 0) {
    for (const cmd of result.customCommands) {
      if (cmd.success) {
        console.log(chalk.green(`  ✓ ${cmd.command}`))
      } else {
        console.log(chalk.red(`  ✖ ${cmd.command}: ${cmd.output?.slice(0, 80) || 'failed'}`))
      }
    }
  }
}

/**
 * Display validation check results
 */
function displayValidationResults(validation: {
  success: boolean
  checks: ValidationCheck[]
}): void {
  console.log(chalk.cyan('\n✅ Validation:\n'))

  for (const check of validation.checks) {
    if (check.passed) {
      console.log(chalk.green(`  ✓ ${check.name} — ${check.message || 'passed'}`))
    } else {
      console.log(chalk.red(`  ✖ ${check.name} — ${check.message || 'failed'}`))
    }
  }

  if (!validation.success) {
    console.log(chalk.yellow('\n  ⚠ Some validation checks failed. Your site may need attention.'))
  }
}

export async function deployCommand(
  environment: string,
  options: DeployOptions = {},
  deps: DeployDeps = {}
) {
  console.log(chalk.cyan('\n⚡ StrataWP Deployment\n'))

  const configManager = new DeployConfigManager()
  const manifestManager = new ManifestManager()

  // Load environment configuration
  const envConfig = await configManager.loadEnvironment(environment)

  if (!envConfig) {
    console.log(
      chalk.red(
        `\n✖ Environment "${environment}" not found. Run ${chalk.cyan('stratawp deploy:setup')} first.\n`
      )
    )
    process.exitCode = 1
    return
  }

  if (!options.useGlobalConfig) {
    const refusal = await configManager.globalFallbackRefusal(environment, envConfig)
    if (refusal) {
      console.log(chalk.red(`\n✖ ${refusal}\n`))
      process.exitCode = 1
      return
    }
  }

  const unresolved = unresolvedEnvRefusal(environment, envConfig)
  if (unresolved) {
    console.log(chalk.red(`\n✖ ${unresolved}\n`))
    process.exitCode = 1
    return
  }

  // Refuse before any side effect (build, snapshot): local environments are read-only bake targets
  if (envConfig.type === 'local') {
    console.log(
      chalk.red(
        `\n✖ Environment "${environment}" is a local environment. local environments are for bake, not deploy.\n`
      )
    )
    process.exitCode = 1
    return
  }

  // Display deployment info
  console.log(chalk.white(`Environment: ${chalk.cyan(environment)}`))
  console.log(chalk.white(`Type: ${chalk.cyan(envConfig.type.toUpperCase())}`))
  console.log(chalk.white(`Host: ${chalk.cyan(envConfig.host)}`))
  console.log(chalk.white(`Remote: ${chalk.cyan(envConfig.remotePath)}\n`))

  // Verbose mode helper
  const verbose = options.verbose
  const log = (msg: string) => verbose && console.log(chalk.gray(`[DEBUG] ${msg}`))

  // Build if needed
  const shouldBuild = options.build !== false && (envConfig.buildBefore || options.build)

  if (shouldBuild) {
    console.log(chalk.yellow('📦 Building theme...\n'))
    const spinner = ora('Running build').start()

    try {
      const buildCommand = resolveDeployDefaults(await configManager.load()).buildCommand
      await execa(buildCommand.split(' ')[0], buildCommand.split(' ').slice(1), {
        stdio: 'inherit',
      })
      spinner.succeed(chalk.green('Build complete'))
    } catch (error) {
      spinner.fail(chalk.red('Build failed'))
      console.log(chalk.red(`\n✖ ${error instanceof Error ? error.message : 'Unknown error'}\n`))
      process.exitCode = 1
      return
    }
  }

  // Define themeDir early so it's available for snapshot creation
  const themeDir = process.cwd()

  // Create pre-deploy snapshot (unless --no-backup, or a dry run, which writes nothing)
  if (options.backup !== false && !options.dryRun) {
    const snapshotSpinner = ora('Creating pre-deploy snapshot...').start()

    try {
      const snapshotManager = new SnapshotManager()

      const snapshot = await snapshotManager.createSnapshot({
        environment,
        themePath: themeDir,
        // Deploy snapshots hold theme files only. Database backups are the
        // .stratawp-snapshots/backup-*.sql.gz files that sync:db:push writes.
        databaseDump: `-- No database in deploy snapshots (${environment})`,
        gitRef: await getGitRef(),
        gitBranch: await getGitBranch(),
      })

      snapshotSpinner.succeed(chalk.green(`Snapshot created: ${snapshot.id}`))
    } catch (snapshotError) {
      snapshotSpinner.warn(
        chalk.yellow(
          `Could not create snapshot: ${snapshotError instanceof Error ? snapshotError.message : 'Unknown error'}`
        )
      )
      // Continue with deployment even if snapshot fails
    }
  }

  // Prepare file list
  console.log(chalk.yellow('\n📋 Preparing files...\n'))
  const spinner = ora('Scanning files').start()

  try {
    const defaults = resolveDeployDefaults(await configManager.load())

    // Verbose: Show working directory and patterns
    log(`Working directory: ${themeDir}`)
    log(`Include patterns: ${JSON.stringify(defaults.deployInclude)}`)
    log(`Exclude patterns: ${JSON.stringify(defaults.deployIgnore)}`)

    const filter = new FileFilter(themeDir, {
      include: defaults.deployInclude,
      exclude: defaults.deployIgnore,
      verbose: options.verbose,
    })

    await filter.loadDeployIgnore()

    const files = await filter.scanDirectory(envConfig.remotePath)
    spinner.succeed(
      chalk.green(
        `Found ${files.length} files (${FileFilter.formatSize(FileFilter.calculateTotalSize(files))})`
      )
    )

    // Verbose: Show all scanned files
    if (verbose) {
      console.log(chalk.gray('\n[DEBUG] Files to deploy:'))
      files.forEach((f) => console.log(chalk.gray(`  - ${f.relativePath}`)))
      console.log('')
    }

    // Load previous deployment for comparison (unless --fresh flag is used)
    const manifestKey = ManifestManager.keyFor(environment, themeDir, envConfig)
    const previousManifest = options.fresh ? null : await manifestManager.loadCurrent(manifestKey)
    let changes = {
      added: files,
      modified: [] as any[],
      deleted: [] as any[],
      unchanged: [] as any[],
    }

    if (options.fresh) {
      console.log(chalk.yellow('\n🔄 Fresh deploy - uploading all files'))
    } else if (previousManifest) {
      changes = FileFilter.compareFileLists(files, previousManifest.files)
      console.log(chalk.white('\nChanges:'))
      if (changes.added.length > 0) {
        console.log(chalk.green(`  Added: ${changes.added.length} files`))
      }
      if (changes.modified.length > 0) {
        console.log(chalk.yellow(`  Modified: ${changes.modified.length} files`))
      }
      if (changes.deleted.length > 0) {
        console.log(chalk.red(`  Deleted: ${changes.deleted.length} files`))
      }
      if (changes.unchanged.length > 0) {
        console.log(chalk.gray(`  Unchanged: ${changes.unchanged.length} files`))
      }
    }

    const deleteRemoved = envConfig.deleteRemoved === true
    const orphans = orphanRemotePaths(changes.deleted, envConfig.remotePath)
    if (orphans.paths.length > 0 && !deleteRemoved) {
      console.log(
        chalk.yellow(
          `\n  ${orphans.paths.length} file${orphans.paths.length === 1 ? '' : 's'} removed locally will stay on the server. Set "deleteRemoved": true for ${environment} to delete them.`
        )
      )
    }

    // Dry run mode
    if (options.dryRun) {
      console.log(chalk.cyan('\n🔍 Dry Run Mode - No files will be deployed\n'))
      console.log(chalk.white('Files to deploy:'))
      const filesToDeploy = [...changes.added, ...changes.modified]
      filesToDeploy.slice(0, 10).forEach((file) => {
        console.log(chalk.gray(`  - ${file.relativePath}`))
      })
      if (filesToDeploy.length > 10) {
        console.log(chalk.gray(`  ... and ${filesToDeploy.length - 10} more`))
      }
      if (deleteRemoved && orphans.paths.length > 0) {
        console.log(chalk.white('\nFiles to delete from the server:'))
        orphans.paths.forEach((remote) => console.log(chalk.red(`  - ${remote}`)))
      }
      await clearQueuedCopies(environment, envConfig, themeDir, options, deps)
      console.log('')
      return
    }

    // Confirmation prompt (unless --force)
    if (!options.force) {
      console.log('')
      const { confirm } = await prompts({
        type: 'confirm',
        name: 'confirm',
        message: `Ready to deploy to ${chalk.cyan(environment)}?`,
        initial: true,
      })

      if (!confirm) {
        console.log(chalk.yellow('\n✖ Deployment cancelled\n'))
        return
      }
    }

    // Create deployer
    const deployer = createDeployer(envConfig)

    // Set up progress callback
    const progressSpinner = ora('Deploying').start()
    deployer.setProgressCallback((progress) => {
      progressSpinner.text = `Deploying (${progress.current}/${progress.total}) ${progress.currentFile || ''}`
    })

    // Deploy with full lifecycle (upload → post-deploy → validation)
    console.log(chalk.yellow('\n🚀 Deploying...\n'))

    const createBackup = options.backup !== false && envConfig.backup?.enabled !== false
    const filesToDeploy = [...changes.added, ...changes.modified]
    const result = await deployer.deploy(filesToDeploy, {
      createBackup,
      keepBackups: envConfig.backup?.keepLast ?? DEFAULT_KEEP_BACKUPS,
      deleteOrphaned: deleteRemoved,
      orphanedFiles: changes.deleted,
      postDeploy: envConfig.postDeploy,
      validate: true,
    })

    if (result.success) {
      const validationFailed = result.validation?.success === false
      if (validationFailed) {
        progressSpinner.warn(chalk.yellow('Files uploaded, but validation failed'))
      } else {
        progressSpinner.succeed(chalk.green('Deployment complete!'))
      }

      // Save manifest
      const manifest = await manifestManager.create(
        environment,
        files,
        await computeBuildHash(themeDir),
        {
          addedFiles: changes.added.length,
          modifiedFiles: changes.modified.length,
          deletedFiles: changes.deleted.length,
          backupPath: result.backupPath,
        }
      )
      manifest.key = manifestKey
      await manifestManager.save(manifest)

      // Display file deployment summary
      console.log(chalk.green('\n✓ Deployment Summary:\n'))
      console.log(
        chalk.white(
          `  Deployed: ${result.filesUploaded} files (${FileFilter.formatSize(FileFilter.calculateTotalSize(filesToDeploy))})`
        )
      )
      if (result.filesDeleted > 0) {
        console.log(chalk.white(`  Deleted from the server: ${result.filesDeleted} files`))
      }
      if (result.backupPath) {
        console.log(chalk.white(`  Backup: ${result.backupPath}`))
      }
      console.log(chalk.white(`  Duration: ${(result.duration / 1000).toFixed(1)}s`))

      // Display post-deploy results
      if (result.postDeploy) {
        displayPostDeployResults(result.postDeploy)
      }

      // Display validation results
      if (result.validation) {
        displayValidationResults(result.validation)
      }

      // Template sync for FSE themes (when database is enabled and using SSH)
      if (envConfig.database?.enabled && envConfig.type === 'ssh') {
        console.log(chalk.cyan('\n📝 FSE Template Sync:\n'))
        console.log(
          chalk.dim(
            `  Templates in database can be synced with: ${chalk.cyan(`stratawp sync:templates ${environment}`)}`
          )
        )
        console.log(
          chalk.dim(
            `  URL mapping: ${envConfig.database.localUrl} → ${envConfig.database.remoteUrl}`
          )
        )
      }

      // Clear the database copies bake queued, only once the files are up and validated.
      if (validationFailed) {
        console.log(
          chalk.red('\n✖ Deployment failed validation: the files are uploaded, check the site.\n')
        )
        process.exitCode = 1
        if ((await queuedClears(themeDir, environment)) > 0) {
          console.log(
            chalk.yellow(
              `Not clearing the baked database copies: validation failed. Run stratawp bake:clear ${environment} once the site is healthy.\n`
            )
          )
        }
      } else {
        console.log(chalk.green('\n✓ Deployment successful!\n'))
        await clearQueuedCopies(environment, envConfig, themeDir, options, deps)
      }
    } else {
      process.exitCode = 1
      progressSpinner.fail(chalk.red('Deployment failed'))
      console.log(chalk.red(`\n✖ ${result.errorMessage}\n`))

      // Update manifest status
      const failedManifest = await manifestManager.create(
        environment,
        files,
        await computeBuildHash(themeDir),
        {
          addedFiles: changes.added.length,
          modifiedFiles: changes.modified.length,
          deletedFiles: changes.deleted.length,
        }
      )
      failedManifest.status = 'failed'
      failedManifest.metadata.errorMessage = result.errorMessage
      failedManifest.key = manifestKey
      // History only: a failed deploy must not become the next deploy's baseline.
      await manifestManager.save(failedManifest, { current: false })
    }
  } catch (error) {
    process.exitCode = 1
    spinner.fail(chalk.red('Deployment failed'))
    console.log(chalk.red(`\n✖ ${error instanceof Error ? error.message : 'Unknown error'}\n`))
  }
}

/**
 * Create the appropriate deployer based on config type
 */
export function createDeployer(config: any): BaseDeployer {
  switch (config.type) {
    case 'ftp':
    case 'sftp':
      return new FTPDeployer(config)
    case 'ssh':
      return new SSHDeployer(config)
    case 'local':
      throw new Error('local environments are for bake, not deploy')
    // case 'git':
    //   return new GitDeployer(config)
    default:
      throw new Error(`Unsupported deployment type: ${config.type}`)
  }
}

/**
 * List configured environments
 */
export async function listCommand() {
  console.log(chalk.cyan('\n📋 Configured Environments\n'))

  const configManager = new DeployConfigManager()
  const environments = await configManager.listEnvironments()

  if (environments.length === 0) {
    console.log(
      chalk.yellow(
        `No environments configured. Run ${chalk.cyan('stratawp deploy:setup')} to get started.\n`
      )
    )
    return
  }

  const source = await configManager.activeConfigPath()
  if (source) console.log(chalk.gray(`From ${source}\n`))

  for (const env of environments) {
    const config = await configManager.loadEnvironment(env)
    if (config) {
      console.log(chalk.white(`${chalk.cyan(env)}`))
      console.log(chalk.gray(`  Type: ${config.type}`))
      if (config.type === 'local') {
        console.log(chalk.gray(`  wpCli: ${config.wpCli ?? '(not set)'}\n`))
      } else {
        console.log(chalk.gray(`  Host: ${config.host}`))
        console.log(chalk.gray(`  Path: ${config.remotePath}\n`))
      }
    }
  }
}

/**
 * Test connection to an environment
 */
export async function testCommand(environment: string) {
  console.log(chalk.cyan(`\n🔌 Testing connection to ${environment}...\n`))

  const configManager = new DeployConfigManager()
  const envConfig = await configManager.loadEnvironment(environment)

  if (!envConfig) {
    console.log(
      chalk.red(
        `\n✖ Environment "${environment}" not found. Run ${chalk.cyan('stratawp deploy:setup')} first.\n`
      )
    )
    process.exitCode = 1
    return
  }

  const unresolved = unresolvedEnvRefusal(environment, envConfig)
  if (unresolved) {
    console.log(chalk.red(`\n✖ ${unresolved}\n`))
    process.exitCode = 1
    return
  }

  const spinner = ora('Connecting').start()

  try {
    const deployer = createDeployer(envConfig)
    const result = await deployer.testConnection()

    if (result) {
      spinner.succeed(chalk.green('Connection successful!'))
      console.log(chalk.white(`\n  Host: ${envConfig.host}`))
      console.log(chalk.white(`  Port: ${envConfig.port}`))
      console.log(chalk.white(`  Type: ${envConfig.type.toUpperCase()}\n`))
    } else {
      spinner.fail(chalk.red('Connection failed'))
      process.exitCode = 1
    }
  } catch (error) {
    spinner.fail(chalk.red('Connection test failed'))
    console.log(chalk.red(`\n✖ ${error instanceof Error ? error.message : 'Unknown error'}\n`))
    process.exitCode = 1
  }
}
