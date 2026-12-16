// packages/sync/src/database/ssh-restore.ts
/**
 * SSH-based database restore: the dump travels over the verified SSH connection
 * and is loaded on the server with WP-CLI, which reads the credentials from
 * wp-config.php. The database port never has to be reachable from outside.
 */

import { NodeSSH } from 'node-ssh'
import { randomBytes } from 'node:crypto'
import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import type { RestoreOptions, RestoreResult } from '../types.js'
import { connectSsh } from '../ssh/connect.js'
import {
  REMOTE_MKTEMP,
  SSHDatabaseDumper,
  isSafeRemotePath,
  shellQuote,
  type SSHDumpConfig,
} from './ssh-dump.js'
import {
  backupFilePath,
  planAtomicRestore,
  quoteIdentifier,
  splitSqlStatements,
  swapStatement,
} from './restore.js'
import { UrlReplacer } from './url-replace.js'

export type SSHRestoreConfig = SSHDumpConfig

/**
 * The remote `wp db query` command, reading SQL from `file` or, without one, from
 * stdin. `--binary-mode` stops the mysql client from running client commands such
 * as `\!` (shell) that a crafted dump could carry outside a string.
 */
export function buildQueryCommand(args: {
  wpPath: string
  wpCli: string
  file?: string
  skipColumnNames?: boolean
}): string {
  let command = `cd -- ${shellQuote(args.wpPath)} && ${args.wpCli} db query --binary-mode`
  if (args.skipColumnNames) command += ' --skip-column-names'
  if (args.file) command += ` < ${shellQuote(args.file)}`
  return command
}

export class SSHDatabaseRestorer {
  private config: SSHRestoreConfig
  private ssh: NodeSSH

  constructor(config: SSHRestoreConfig) {
    this.config = config
    this.ssh = new NodeSSH()
  }

  private wpCli(): string {
    return this.config.wpCliPath || 'wp'
  }

  /** Run SQL given on stdin through `wp db query`; throws with the server's message on failure. */
  private async query(sql: string, skipColumnNames = false): Promise<string> {
    const result = await this.ssh.execCommand(
      buildQueryCommand({ wpPath: this.config.wpPath, wpCli: this.wpCli(), skipColumnNames }),
      { stdin: sql }
    )
    if (result.code !== 0) {
      throw new Error(result.stderr || result.stdout || `wp db query exited with ${result.code}`)
    }
    return result.stdout
  }

  /**
   * Load the dump into staging tables on the server, then swap them in with one
   * RENAME TABLE, as DatabaseRestorer's atomic restore does. If anything fails
   * before the swap, the staging tables are dropped and the live tables are untouched.
   */
  async restoreFromSQL(sql: string, options: RestoreOptions = {}): Promise<RestoreResult> {
    let processedSQL = sql
    if (options.urlReplacements && options.urlReplacements.length > 0) {
      processedSQL = new UrlReplacer(options.urlReplacements).replaceInSQL(sql)
    }

    if (options.dryRun) {
      console.log('Dry run - SQL to execute:')
      console.log(processedSQL.slice(0, 1000) + '...')
      return { statements: 0, leftoverTables: [] }
    }

    // Plan before connecting, so SQL that cannot be staged is refused with nothing sent.
    const tag = randomBytes(3).toString('hex')
    const { plan, staging } = planAtomicRestore(splitSqlStatements(processedSQL), tag)

    const localFile = path.join(os.tmpdir(), `stratawp-db-push-${tag}.sql`)
    let remoteFile: string | undefined

    try {
      await fs.writeFile(localFile, plan.map((statement) => `${statement};\n`).join(''), {
        mode: 0o600,
      })
      await connectSsh(this.ssh, this.config.ssh)

      const created = await this.ssh.execCommand(REMOTE_MKTEMP)
      remoteFile = created.stdout.trim()
      if (created.code !== 0 || !isSafeRemotePath(remoteFile)) {
        remoteFile = undefined
        throw new Error(
          `Failed to create a private temp file on the server: ${created.stderr || created.stdout}`
        )
      }
      await this.ssh.putFile(localFile, remoteFile)

      try {
        const load = await this.ssh.execCommand(
          buildQueryCommand({ wpPath: this.config.wpPath, wpCli: this.wpCli(), file: remoteFile })
        )
        if (load.code !== 0) {
          throw new Error(`Failed to load the database: ${load.stderr || load.stdout}`)
        }

        const existing = new Set(
          (await this.query('SHOW TABLES', true))
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
        )
        const { rename, retired } = swapStatement(staging, existing, tag)
        if (rename) {
          await this.query(rename)
        }

        // The swap is done: failing to drop a retired copy must not report the restore as failed.
        const leftoverTables: string[] = []
        for (const old of retired) {
          await this.query(`DROP TABLE IF EXISTS ${quoteIdentifier(old)}`).catch(() => {
            leftoverTables.push(old)
          })
        }
        return { statements: plan.length, leftoverTables }
      } catch (error) {
        // Before the swap: remove the staging copies. The live tables were never touched.
        for (const staged of staging.values()) {
          await this.query(`DROP TABLE IF EXISTS ${quoteIdentifier(staged)}`).catch(() => {})
        }
        throw error
      }
    } finally {
      if (remoteFile && this.ssh.isConnected()) {
        await this.ssh.execCommand(`rm -f -- ${shellQuote(remoteFile)}`).catch(() => undefined)
      }
      await fs.unlink(localFile).catch(() => undefined)
      if (this.ssh.isConnected()) this.ssh.dispose()
    }
  }

  /** Back up the remote database over SSH (`wp db export`) to a local file before a restore. */
  async createBackup(label?: string): Promise<string> {
    const backupPath = backupFilePath(label)
    await fs.mkdir('.stratawp-snapshots', { recursive: true })
    await new SSHDatabaseDumper(this.config).dumpToFile(backupPath, { compress: true })
    return backupPath
  }
}
