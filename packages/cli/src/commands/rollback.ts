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

/** A backup by its id, or by its 1-based position in the list (1 is the newest). */
export function findBackup(backups: Backup[], snapshot: string): Backup | undefined {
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

  // Support numeric indices
  const s1 = isNaN(parseInt(id1))
    ? snapshots.find((s) => s.id === id1)
    : snapshots[parseInt(id1) - 1]
  const s2 = isNaN(parseInt(id2))
    ? snapshots.find((s) => s.id === id2)
    : snapshots[parseInt(id2) - 1]

  if (!s1 || !s2) {
    spinner.fail('Snapshot not found')
    return
  }

  spinner.text = 'Comparing snapshots...'

  const db1 = await manager.getDatabaseDump(s1.id)
  const db2 = await manager.getDatabaseDump(s2.id)

  const sqlDiff = DiffEngine.compareSQLDumps(db1, db2)

  spinner.succeed('Comparison complete')

  console.log(chalk.bold('\nChanges from snapshot ' + id1 + ' to ' + id2 + ':\n'))

  if (sqlDiff.tablesAdded.length > 0) {
    console.log(chalk.green('Tables added:'))
    sqlDiff.tablesAdded.forEach((t) => console.log(chalk.green(`  + ${t}`)))
  }

  if (sqlDiff.tablesDeleted.length > 0) {
    console.log(chalk.red('Tables deleted:'))
    sqlDiff.tablesDeleted.forEach((t) => console.log(chalk.red(`  - ${t}`)))
  }

  if (sqlDiff.tablesModified.length > 0) {
    console.log(chalk.yellow('Tables modified:'))
    sqlDiff.tablesModified.forEach((t) => console.log(chalk.yellow(`  ~ ${t}`)))
  }

  console.log()
  console.log(
    `Row changes: ${chalk.green('+' + sqlDiff.rowsAdded)} ${chalk.red('-' + sqlDiff.rowsDeleted)}`
  )
  console.log()
}

export async function rollbackMarkStableCommand(id: string) {
  const manager = new SnapshotManager()
  const snapshots = await manager.listSnapshots()

  const snapshot = isNaN(parseInt(id))
    ? snapshots.find((s) => s.id === id)
    : snapshots[parseInt(id) - 1]

  if (!snapshot) {
    console.log(chalk.red('Snapshot not found'))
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
