// packages/cli/src/commands/sync.ts
import chalk from 'chalk'
import ora from 'ora'
import prompts from 'prompts'
import {
  DatabaseDumper,
  SSHDatabaseDumper,
  SSHDatabaseRestorer,
  DatabaseRestorer,
  UrlReplacer,
} from '@stratawp/sync'
import * as fs from 'fs/promises'
import * as path from 'path'
import { config as loadEnv } from 'dotenv'

interface SyncConfig {
  environments: Record<string, EnvironmentConfig>
}

interface SSHConfig {
  host: string
  port?: number
  user: string
  key?: string
  passphrase?: string
  knownHostsPath?: string // Defaults to ~/.ssh/known_hosts
  hostKeyChecking?: 'yes' | 'accept-new' // Defaults to 'yes': unknown hosts are refused
}

interface EnvironmentConfig {
  name: string
  url: string
  ssh?: SSHConfig
  wpPath?: string // WordPress path on remote server (required when using SSH)
  wpCliPath?: string // Optional custom WP-CLI path
  protected?: boolean // sync:db:push makes you type the environment name; --force cannot skip it
  database: {
    host: string
    port?: number
    user: string
    password: string
    database: string
    socketPath?: string
    /** TLS for direct connections: `{ ca, rejectUnauthorized }`, or false for plaintext */
    ssl?: false | { ca?: string; rejectUnauthorized?: boolean }
  }
}

type DatabaseSettings = EnvironmentConfig['database']

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

/**
 * TLS for a direct (non-SSH) push. A local host or socket may stay plaintext.
 * Any other host gets verified TLS unless the environment sets `ssl: false`,
 * which pushes in plaintext and is reported by `plaintext` so the push can warn.
 */
export function directPushTls(database: DatabaseSettings): {
  ssl: false | { ca?: string; rejectUnauthorized: boolean }
  plaintext: boolean
} {
  if (database.ssl) {
    return {
      ssl: { ...database.ssl, rejectUnauthorized: database.ssl.rejectUnauthorized !== false },
      plaintext: false,
    }
  }
  const local = !!database.socketPath || LOCAL_HOSTS.has(database.host.trim().toLowerCase())
  if (local) return { ssl: false, plaintext: false }
  if (database.ssl === false) return { ssl: false, plaintext: true }
  return { ssl: { rejectUnauthorized: true }, plaintext: false }
}

/** SSH settings for @stratawp/sync, asking for the key passphrase when none is set. */
async function sshSettings(env: EnvironmentConfig & { ssh: SSHConfig }) {
  let passphrase = env.ssh.passphrase || process.env.STRATAWP_SSH_PASSPHRASE
  if (env.ssh.key && !passphrase) {
    const response = await prompts({
      type: 'password',
      name: 'passphrase',
      message: 'SSH key passphrase (or set STRATAWP_SSH_PASSPHRASE env var):',
    })
    passphrase = response.passphrase
  }
  return {
    host: env.ssh.host,
    port: env.ssh.port || 22,
    username: env.ssh.user,
    privateKey: env.ssh.key,
    passphrase,
    knownHostsPath: env.ssh.knownHostsPath,
    hostKeyChecking: env.ssh.hostKeyChecking,
  }
}

export async function syncDbPullCommand(
  environment: string,
  options: {
    tables?: string
    /** false when --no-url-replace is passed */
    urlReplace?: boolean
    dryRun?: boolean
  }
) {
  const config = await loadSyncConfig()
  if (config === false) return

  if (!config) {
    console.log(chalk.red('No sync configuration found.'))
    console.log(chalk.dim('Create a .stratawp-sync.json file in your project root.'))
    console.log(chalk.dim('\nExample configuration (with SSH - recommended):'))
    console.log(
      chalk.dim(
        JSON.stringify(
          {
            environments: {
              local: {
                name: 'local',
                url: 'http://local.test',
                database: { host: 'localhost', user: 'root', password: '', database: 'wordpress' },
              },
              production: {
                name: 'production',
                url: 'https://example.com',
                ssh: {
                  host: 'ssh.example.com',
                  port: 22,
                  user: 'deploy',
                  key: '~/.ssh/id_rsa',
                },
                wpPath: '/var/www/html',
                database: {
                  host: '127.0.0.1',
                  user: 'dbuser',
                  password: 'pass',
                  database: 'wp_prod',
                },
              },
            },
          },
          null,
          2
        )
      )
    )
    console.log(chalk.dim('\nNote: SSH config is recommended for production databases that only'))
    console.log(chalk.dim('allow local connections. Set STRATAWP_SSH_PASSPHRASE env var for'))
    console.log(chalk.dim('encrypted keys to avoid passphrase prompts.'))
    process.exitCode = 1
    return
  }

  const remoteEnv = config.environments[environment]
  const localEnv = config.environments['local']

  if (!remoteEnv) {
    console.log(chalk.red(`Environment "${environment}" not found in config.`))
    console.log(chalk.dim(`Available environments: ${Object.keys(config.environments).join(', ')}`))
    process.exitCode = 1
    return
  }

  if (!localEnv) {
    console.log(chalk.red('Local environment not configured in .stratawp-sync.json'))
    process.exitCode = 1
    return
  }

  const spinner = ora(`Connecting to ${environment}...`).start()

  try {
    // Dump remote database
    spinner.text = `Dumping database from ${environment}...`

    let sql: string
    const dumpOptions = options.tables ? { tables: options.tables.split(',') } : {}

    // Use SSH-based dump if SSH config is present (recommended for production)
    if (remoteEnv.ssh) {
      if (!remoteEnv.wpPath) {
        spinner.fail('SSH sync requires wpPath to be configured')
        console.log(chalk.dim('Add "wpPath": "/path/to/wordpress" to your environment config'))
        process.exitCode = 1
        return
      }

      spinner.stop()
      const ssh = await sshSettings({ ...remoteEnv, ssh: remoteEnv.ssh })
      spinner.start()

      const sshDumper = new SSHDatabaseDumper({
        ssh,
        wpPath: remoteEnv.wpPath,
        wpCliPath: remoteEnv.wpCliPath,
      })

      sql = await sshDumper.generateDumpSQL(dumpOptions)
    } else {
      // Direct MySQL connection (only works if database is publicly accessible)
      const dumper = new DatabaseDumper(remoteEnv.database)
      sql = await dumper.generateDumpSQL(dumpOptions)
    }

    spinner.text = 'Detecting URLs to replace...'

    // Detect and show URL replacements
    const detectedUrls = UrlReplacer.detectUrls(sql)
    const relevantUrls = detectedUrls.filter((url) =>
      url.includes(remoteEnv.url.replace(/^https?:\/\//, ''))
    )

    spinner.stop()

    if (!options.dryRun && options.urlReplace !== false && relevantUrls.length > 0) {
      console.log(chalk.bold('\nURL replacements:'))
      console.log(chalk.dim(`  ${remoteEnv.url} → ${localEnv.url}`))

      const { confirmed } = await prompts({
        type: 'confirm',
        name: 'confirmed',
        message: 'Proceed with database import?',
        initial: true,
      })

      if (!confirmed) {
        console.log(chalk.yellow('Cancelled.'))
        process.exitCode = 1
        return
      }
    }

    if (options.dryRun) {
      console.log(chalk.yellow('\nDry run - no changes made.'))
      console.log(chalk.dim(`Would import ${sql.length} bytes of SQL`))
      return
    }

    spinner.start('Backing up local database...')

    const restorer = new DatabaseRestorer(localEnv.database)
    const backupPath = await restorer.createBackup()

    spinner.text = 'Importing database...'

    const result = await restorer.restoreFromSQL(sql, {
      urlReplacements:
        options.urlReplace === false ? [] : [{ from: remoteEnv.url, to: localEnv.url }],
      atomic: true,
    })

    spinner.succeed(`Database synced from ${environment}`)
    console.log(chalk.dim(`  Backup saved to: ${backupPath}`))
    warnLeftoverTables(result?.leftoverTables)
  } catch (error) {
    spinner.fail('Sync failed')
    console.error(chalk.red(error instanceof Error ? error.message : String(error)))
    process.exitCode = 1
  }
}

/** Retired copies of the replaced tables that could not be dropped after a successful swap. */
function warnLeftoverTables(tables: string[] | undefined) {
  if (!tables?.length) return
  console.log(
    chalk.yellow(
      `  The import succeeded, but these copies of the replaced tables could not be dropped: ${tables.join(', ')}`
    )
  )
  console.log(chalk.dim('  They are safe to drop once you have checked the site.'))
}

export async function syncDbPushCommand(
  environment: string,
  options: {
    tables?: string
    /** false when --no-url-replace is passed */
    urlReplace?: boolean
    dryRun?: boolean
    force?: boolean
  }
) {
  const config = await loadSyncConfig()
  if (config === false) return

  if (!config) {
    console.log(chalk.red('No sync configuration found.'))
    process.exitCode = 1
    return
  }

  const remoteEnv = config.environments[environment]
  const localEnv = config.environments['local']

  if (!remoteEnv || !localEnv) {
    console.log(chalk.red('Environment not found in config.'))
    process.exitCode = 1
    return
  }

  // With SSH, the push goes over the verified SSH connection and WP-CLI loads it on
  // the server. Without it, it connects to the database directly, over TLS unless local.
  const viaSsh = remoteEnv.ssh
  if (viaSsh && !remoteEnv.wpPath) {
    console.log(chalk.red('Pushing over SSH requires wpPath to be configured.'))
    console.log(chalk.dim('Add "wpPath": "/path/to/wordpress" to your environment config'))
    process.exitCode = 1
    return
  }
  const tls = directPushTls(remoteEnv.database)
  const target = viaSsh
    ? `the WordPress database at ${remoteEnv.wpPath} on ${viaSsh.host} (over SSH)`
    : `${remoteEnv.database.database} on ${remoteEnv.database.host}`

  if (!viaSsh && tls.plaintext) {
    console.log(
      chalk.bold.red(
        `\n⚠️  ${environment} has "ssl": false: the database password and every row cross the network unencrypted.`
      )
    )
    console.log(
      chalk.dim('  Configure "ssh" to push over SSH, or remove "ssl": false to require TLS.')
    )
  }

  // Every push asks first. --force skips that, except for a protected
  // environment, where the user must type its name.
  if (!options.dryRun && !(await confirmPush(environment, remoteEnv, target, options.force))) {
    console.log(chalk.yellow('Cancelled. Nothing was changed.'))
    process.exitCode = 1
    return
  }

  const spinner = ora('Dumping local database...').start()

  let sql: string
  try {
    const dumper = new DatabaseDumper(localEnv.database)
    sql = await dumper.generateDumpSQL(options.tables ? { tables: options.tables.split(',') } : {})
  } catch (error) {
    spinner.fail('Could not dump the local database')
    console.error(chalk.red(error instanceof Error ? error.message : String(error)))
    process.exitCode = 1
    return
  }

  if (options.dryRun) {
    spinner.stop()
    console.log(chalk.yellow('\nDry run - no changes made.'))
    console.log(chalk.dim(`Would back up ${target}, then push ${sql.length} bytes of SQL`))
    return
  }

  let restorer: DatabaseRestorer | SSHDatabaseRestorer
  if (viaSsh && remoteEnv.wpPath) {
    spinner.stop()
    const ssh = await sshSettings({ ...remoteEnv, ssh: viaSsh })
    spinner.start()
    restorer = new SSHDatabaseRestorer({
      ssh,
      wpPath: remoteEnv.wpPath,
      wpCliPath: remoteEnv.wpCliPath,
    })
  } else {
    restorer = new DatabaseRestorer({ ...remoteEnv.database, ssl: tls.ssl })
  }

  // Back up the remote first. Without a backup there is no push.
  let backupPath: string
  try {
    spinner.text = `Backing up ${target}...`
    backupPath = await restorer.createBackup(environment)
  } catch (error) {
    spinner.fail(`Could not back up ${environment}`)
    console.error(
      chalk.red(`Backup failed: ${error instanceof Error ? error.message : String(error)}`)
    )
    console.log(chalk.yellow(`No changes were made to ${environment}.`))
    process.exitCode = 1
    return
  }

  try {
    spinner.text = `Pushing to ${environment}...`
    const result = await restorer.restoreFromSQL(sql, {
      urlReplacements:
        options.urlReplace === false ? [] : [{ from: localEnv.url, to: remoteEnv.url }],
      atomic: true,
    })

    spinner.succeed(`Database pushed to ${environment}`)
    console.log(chalk.dim(`  Backup of the previous ${environment} database: ${backupPath}`))
    warnLeftoverTables(result?.leftoverTables)
  } catch (error) {
    spinner.fail(`Push to ${environment} failed`)
    console.error(chalk.red(error instanceof Error ? error.message : String(error)))
    console.log(
      chalk.yellow(
        `${environment} is unchanged: the push loads into staging tables and only swaps them in once every table has loaded.`
      )
    )
    console.log(chalk.dim(`  Backup taken before the push: ${backupPath}`))
    process.exitCode = 1
  }
}

/** Ask before overwriting a remote database. Protected environments must type their name. */
async function confirmPush(
  environment: string,
  env: EnvironmentConfig,
  target: string,
  force?: boolean
): Promise<boolean> {
  if (env.protected) {
    console.log(chalk.bold.red(`\n⚠️  ${environment} is protected. This overwrites ${target}.`))
    const { typed } = await prompts({
      type: 'text',
      name: 'typed',
      message: `Type "${environment}" to push:`,
    })
    return typed === environment
  }

  if (force) return true

  console.log(chalk.bold.yellow(`\n⚠️  This overwrites ${target} with your local database.`))
  const { confirmed } = await prompts({
    type: 'confirm',
    name: 'confirmed',
    message: `Push to ${environment}? A backup is taken first.`,
    initial: false,
  })
  return confirmed === true
}

const ENV_REFERENCE = /^\$\{([^}]+)\}$/

/**
 * Replace every string value that is exactly a ${VAR} reference with that variable,
 * as the deploy config does. Returns the names of referenced variables that are not set.
 */
export function resolveSyncEnv<T>(
  config: T,
  env: NodeJS.ProcessEnv = process.env
): { config: T; missing: string[] } {
  const missing = new Set<string>()
  const resolve = (value: unknown): unknown => {
    if (typeof value === 'string') {
      const match = ENV_REFERENCE.exec(value)
      if (!match) return value
      const resolved = env[match[1]]
      if (resolved === undefined) {
        missing.add(match[1])
        return value
      }
      return resolved
    }
    if (Array.isArray(value)) return value.map(resolve)
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v)]))
    }
    return value
  }
  return { config: resolve(config) as T, missing: [...missing] }
}

/** null when there is no config file; false (exit code set) when it refers to unset variables. */
async function loadSyncConfig(): Promise<SyncConfig | null | false> {
  let raw: SyncConfig
  try {
    const configPath = path.join(process.cwd(), '.stratawp-sync.json')
    const content = await fs.readFile(configPath, 'utf8')
    raw = JSON.parse(content)
  } catch {
    return null
  }
  loadEnv({ path: path.join(process.cwd(), '.env') })
  const { config, missing } = resolveSyncEnv(raw)
  if (missing.length > 0) {
    console.log(
      chalk.red(`.stratawp-sync.json refers to unset environment variables: ${missing.join(', ')}`)
    )
    console.log(chalk.dim('Set them in your shell or in .env.'))
    process.exitCode = 1
    return false
  }
  return config
}
