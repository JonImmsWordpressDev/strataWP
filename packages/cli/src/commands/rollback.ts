// packages/cli/src/commands/rollback.ts
import chalk from 'chalk'
import path from 'path'
import ora from 'ora'
import prompts from 'prompts'
import { SnapshotManager, DiffEngine } from '@stratawp/sync'
import {
  DeployConfigManager,
  unresolvedEnvRefusal,
  type EnvironmentConfig,
} from '../utils/deploy-config'
import { SSHDeployer } from '../deployers/ssh'
import { ManifestManager } from '../utils/manifest'

export interface RollbackOptions {
  force?: boolean
  /** Use an environment from the global config even when its remotePath is not this theme's folder. */
  useGlobalConfig?: boolean
}

export interface RollbackDeps {
  loadEnvironment?: (environment: string) => Promise<EnvironmentConfig | null>
  /** Why the environment may not be used from this folder, or null (default: the global-config check). */
  globalFallbackRefusal?: (environment: string, config: EnvironmentConfig) => Promise<string | null>
  createDeployer?: (config: EnvironmentConfig) => SSHDeployer
  interactive?: boolean
  /** The theme folder whose deploy baseline is reset after a restore (default: cwd). */
  themeDir?: string
}

type Backup = { id: string; path: string; created: number }

/**
 * Restore the remote theme directory from a backup the SSH deployer made.
 * Only SSH environments have real remote backups; the database is not touched.
 */
export async function rollbackCommand(
  environment: string,
  snapshot: string | undefined,
  options: RollbackOptions = {},
  deps: RollbackDeps = {}
): Promise<void> {
  const loadEnvironment =
    deps.loadEnvironment ?? ((env: string) => new DeployConfigManager().loadEnvironment(env))
  const interactive = deps.interactive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY)

  const envConfig = await loadEnvironment(environment)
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
    // An injected loader is not read from the config files, so it has no global fallback.
    const check =
      deps.globalFallbackRefusal ??
      (deps.loadEnvironment
        ? async () => null
        : (env: string, c: EnvironmentConfig) =>
            new DeployConfigManager().globalFallbackRefusal(env, c))
    const refusal = await check(environment, envConfig)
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

  if (envConfig.type !== 'ssh') {
    console.log(
      chalk.red(
        `\n✖ Rollback needs an SSH environment; "${environment}" is ${envConfig.type.toUpperCase()}.`
      )
    )
    console.log(
      chalk.dim(
        '  Only SSH deploys copy the remote theme into a backup before uploading.\n' +
          '  To go back on this environment, check out an earlier commit and deploy again.\n'
      )
    )
    process.exitCode = 1
    return
  }

  const deployer = (deps.createDeployer ?? ((c) => new SSHDeployer(c)))(envConfig)
  const spinner = ora(`Connecting to ${envConfig.host}...`).start()

  try {
    await deployer.connect()
    spinner.text = 'Listing backups...'
    const backups = await deployer.listBackups()
    const { current, legacy } = await deployer.backupLocations()
    spinner.stop()

    const old = backups.filter((b) => path.posix.dirname(b.path) === legacy)
    if (legacy !== current && old.length > 0) {
      console.log(
        chalk.dim(
          `\n  ${old.length} backup(s) are in the old location ${legacy}, inside the web root.\n` +
            `  New backups go to ${current}; deploys remove the old ones as backups rotate.`
        )
      )
    }

    if (backups.length === 0) {
      console.log(chalk.yellow(`\nNo backups of ${envConfig.remotePath} on ${environment}.`))
      console.log(chalk.dim('  A backup is taken before each SSH deploy unless --no-backup.\n'))
      process.exitCode = 1
      return
    }

    let backup: Backup | undefined
    if (snapshot) {
      backup = findBackup(backups, snapshot)
      if (!backup) {
        console.log(chalk.red(`\n✖ No backup "${snapshot}" on ${environment}.`))
        printBackups(backups)
        process.exitCode = 1
        return
      }
    } else if (!interactive) {
      printBackups(backups)
      console.log(chalk.yellow(`Pass the backup to restore: stratawp rollback ${environment} 1\n`))
      process.exitCode = 1
      return
    } else {
      const { picked } = await prompts({
        type: 'select',
        name: 'picked',
        message: 'Restore which backup?',
        choices: backups.map((b, i) => ({
          title: `${i + 1}. ${b.id}`,
          description: new Date(b.created).toLocaleString(),
          value: b.id,
        })),
      })
      backup = backups.find((b) => b.id === picked)
      if (!backup) {
        console.log(chalk.yellow('Cancelled. Nothing was changed.'))
        process.exitCode = 1
        return
      }
    }

    if (!(await confirmRollback(environment, envConfig, backup, options.force, interactive))) {
      console.log(chalk.yellow('Cancelled. Nothing was changed.'))
      process.exitCode = 1
      return
    }

    spinner.start(`Restoring ${backup.id}...`)
    const { previousPath } = await deployer.rollbackTo(backup.path)
    spinner.succeed(chalk.green(`Restored ${envConfig.remotePath} from ${backup.id}`))

    // The server now holds an older theme than the last deploy record describes,
    // so an incremental deploy would skip files that are out of date there.
    const themeDir = deps.themeDir ?? process.cwd()
    await new ManifestManager().forgetCurrent(
      ManifestManager.keyFor(environment, themeDir, envConfig)
    )
    console.log(
      chalk.dim(
        '  The deploy record for this theme and remote was reset, so the next deploy\n' +
          '  uploads every file. If you deploy this theme from another folder, pass --fresh.'
      )
    )

    if (previousPath) {
      console.log(chalk.dim(`  The replaced theme was kept as ${previousPath}`))
      console.log(
        chalk.dim(
          `  To undo, run stratawp rollback ${environment} ${path.posix.basename(previousPath)}`
        )
      )
    }
    console.log(
      chalk.dim(
        '  The database was not changed. Database rollback is manual: restore the\n' +
          '  .stratawp-snapshots/backup-<environment>-<timestamp>.sql.gz that sync:db:push wrote.'
      )
    )
    console.log(
      chalk.dim('  Flush page and object caches if the site still shows the old theme.\n')
    )
  } catch (error) {
    spinner.fail(chalk.red('Rollback failed'))
    console.log(chalk.red(`\n✖ ${error instanceof Error ? error.message : 'Unknown error'}\n`))
    process.exitCode = 1
  } finally {
    await deployer.disconnect()
  }
}

/** A backup or snapshot by its id, or by its 1-based position in the list (1 is the newest). */
export function findBackup<T extends { id: string }>(
  backups: T[],
  snapshot: string
): T | undefined {
  const byId = backups.find((b) => b.id === snapshot)
  if (byId) return byId
  if (/^[1-9][0-9]*$/.test(snapshot)) return backups[parseInt(snapshot, 10) - 1]
  return undefined
}

function printBackups(backups: Backup[]): void {
  console.log(chalk.bold('\nBackups (newest first):\n'))
  backups.forEach((b, i) => {
    console.log(
      `  ${String(i + 1).padStart(2)}  ${b.id.padEnd(48)} ${new Date(b.created).toLocaleString()}`
    )
  })
  console.log()
}

/** Ask before replacing the remote theme. Protected environments must type their name. */
async function confirmRollback(
  environment: string,
  env: EnvironmentConfig,
  backup: Backup,
  force: boolean | undefined,
  interactive: boolean
): Promise<boolean> {
  const what = `${env.remotePath} on ${environment} with ${backup.id}`

  if (env.protected) {
    if (!interactive) {
      console.log(
        chalk.red(`\n✖ ${environment} is protected: run rollback in a terminal and type its name.`)
      )
      return false
    }
    console.log(chalk.bold.red(`\n⚠️  ${environment} is protected. This replaces ${what}.`))
    const { typed } = await prompts({
      type: 'text',
      name: 'typed',
      message: `Type "${environment}" to roll back:`,
    })
    return typed === environment
  }

  if (force) return true
  if (!interactive) {
    console.log(chalk.red('\n✖ Rollback replaces the remote theme. Pass --force to confirm.'))
    return false
  }

  console.log(chalk.bold.yellow(`\n⚠️  This replaces ${what}.`))
  const { confirmed } = await prompts({
    type: 'confirm',
    name: 'confirmed',
    message: `Roll back ${environment}? The current theme is kept as a backup.`,
    initial: false,
  })
  return confirmed === true
}

export async function rollbackListCommand(options: { environment?: string; limit?: string }) {
  const manager = new SnapshotManager()
  const snapshots = await manager.listSnapshots(options.environment)
  const limit = parseInt(options.limit || '10', 10)
  const limited = snapshots.slice(0, limit)

  if (limited.length === 0) {
    console.log(chalk.yellow('No snapshots found.'))
    console.log(chalk.dim('Snapshots are created automatically during deployment.'))
    return
  }

  console.log(chalk.bold('\nDeployment Snapshots:\n'))

  // Table header
  console.log(
    chalk.dim('  #  ') +
      chalk.dim('Date                 ') +
      chalk.dim('Environment  ') +
      chalk.dim('Size      ') +
      chalk.dim('Status')
  )
  console.log(chalk.dim('─'.repeat(70)))

  limited.forEach((snapshot, index) => {
    const date = new Date(snapshot.createdAt).toLocaleString()
    const size = formatBytes(snapshot.files.sizeBytes + snapshot.database.sizeBytes)
    const status =
      snapshot.status === 'current'
        ? chalk.green('current')
        : snapshot.status === 'stable'
          ? chalk.blue('stable')
          : chalk.dim('archived')

    console.log(
      `  ${String(index + 1).padStart(2)}  ` +
        `${date.padEnd(20)} ` +
        `${snapshot.environment.padEnd(12)} ` +
        `${size.padEnd(9)} ` +
        status
    )
  })

  console.log()
}

export async function rollbackDiffCommand(id1: string, id2: string) {
  const manager = new SnapshotManager()
  const spinner = ora('Loading snapshots...').start()

  const snapshots = await manager.listSnapshots()
  const s1 = findBackup(snapshots, id1)
  const s2 = findBackup(snapshots, id2)

  if (!s1 || !s2) {
    spinner.fail(`Snapshot not found: ${s1 ? id2 : id1}. Run stratawp rollback:list to see them.`)
    process.exitCode = 1
    return
  }

  spinner.text = 'Comparing snapshots...'

  const files = DiffEngine.compareFileHashes(
    await manager.getThemeFileHashes(s1.id),
    await manager.getThemeFileHashes(s2.id)
  )
  // Deploy snapshots hold theme files only, so there is usually no database to compare.
  const hasDatabases = s1.database.tables > 0 && s2.database.tables > 0
  const sql = hasDatabases
    ? DiffEngine.compareSQLDumps(
        await manager.getDatabaseDump(s1.id),
        await manager.getDatabaseDump(s2.id)
      )
    : null

  spinner.succeed('Comparison complete')

  console.log(chalk.bold(`\nChanges from ${s1.id} to ${s2.id}:\n`))

  if (files.added.length + files.deleted.length + files.modified.length === 0) {
    console.log('No theme files changed.')
  }
  printChanges('Files added:', '+', files.added, chalk.green)
  printChanges('Files deleted:', '-', files.deleted, chalk.red)
  printChanges('Files changed:', '~', files.modified, chalk.yellow)

  console.log()
  if (sql) {
    printChanges('Tables added:', '+', sql.tablesAdded, chalk.green)
    printChanges('Tables deleted:', '-', sql.tablesDeleted, chalk.red)
    printChanges('Tables modified:', '~', sql.tablesModified, chalk.yellow)
    console.log(
      `Row changes: ${chalk.green('+' + sql.rowsAdded)} ${chalk.red('-' + sql.rowsDeleted)}`
    )
  } else {
    console.log(chalk.dim('Theme files only: these snapshots hold no database to compare.'))
  }
  console.log()
}

function printChanges(
  title: string,
  sign: string,
  names: string[],
  color: (text: string) => string
): void {
  if (names.length === 0) return
  console.log(color(title))
  for (const name of names) console.log(color(`  ${sign} ${name}`))
}

export async function rollbackMarkStableCommand(id: string) {
  const manager = new SnapshotManager()
  const snapshot = findBackup(await manager.listSnapshots(), id)

  if (!snapshot) {
    console.log(chalk.red('Snapshot not found'))
    process.exitCode = 1
    return
  }

  await manager.markStable(snapshot.id)
  console.log(chalk.green(`Marked snapshot ${snapshot.id} as stable`))
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}
