// packages/sync/src/database/ssh-dump.ts
/**
 * SSH-based Database Dumper
 * Uses SSH to run WP-CLI on remote server and download the dump via SFTP
 *
 * This is the recommended approach for production databases that only allow
 * local connections (127.0.0.1).
 */

import { NodeSSH } from 'node-ssh'
import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import type { SSHConfig, DumpOptions } from '../types.js'
import { createHostVerifier } from '../ssh/known-hosts.js'

export interface SSHDumpConfig {
  ssh: SSHConfig
  wpPath: string // WordPress installation path on remote server
  wpCliPath?: string // Optional custom WP-CLI path (defaults to 'wp')
}

/** Creates a mode-0600 file in the remote user's home and prints its path. */
export const REMOTE_MKTEMP =
  'umask 077 && f=$(mktemp "$HOME/.stratawp-db-export.XXXXXXXX") && chmod 600 "$f" && printf "%s" "$f"'

const TABLE_NAME = /^[A-Za-z0-9_$]+$/

/** Quote a value as one POSIX shell word. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/**
 * Trim and check table names before they reach a remote command. Only unquoted MySQL
 * identifiers (letters, digits, `_` and `$`) are accepted, which covers WordPress tables.
 */
export function validateTableNames(names: string[] | undefined, label = 'tables'): string[] {
  const list = (names ?? []).map((name) => name.trim()).filter((name) => name !== '')
  const invalid = list.filter((name) => name.length > 64 || !TABLE_NAME.test(name))
  if (invalid.length > 0) {
    throw new Error(
      `Invalid table name in ${label}: ${invalid.map((name) => JSON.stringify(name)).join(', ')}. ` +
        'Use plain MySQL table names (letters, digits, _ and $).'
    )
  }
  return list
}

function isSafeRemotePath(value: string): boolean {
  return value.startsWith('/') && !/[\r\n\0]/.test(value)
}

/**
 * The remote `wp db export` command. `wpCli` is the configured command (it may hold
 * arguments, such as `php wp-cli.phar`), so it is not quoted; every value is.
 */
export function buildExportCommand(args: {
  wpPath: string
  wpCli: string
  remoteFile: string
  tables?: string[]
  excludeTables?: string[]
}): string {
  let command = `cd -- ${shellQuote(args.wpPath)} && ${args.wpCli} db export ${shellQuote(args.remoteFile)} --add-drop-table`
  if (args.tables && args.tables.length > 0) {
    command += ` ${shellQuote(`--tables=${args.tables.join(',')}`)}`
  }
  if (args.excludeTables && args.excludeTables.length > 0) {
    command += ` ${shellQuote(`--exclude_tables=${args.excludeTables.join(',')}`)}`
  }
  return command
}

export class SSHDatabaseDumper {
  private config: SSHDumpConfig
  private ssh: NodeSSH

  constructor(config: SSHDumpConfig) {
    this.config = config
    this.ssh = new NodeSSH()
  }

  /**
   * Connect to the SSH server
   */
  private async connect(): Promise<void> {
    const sshConfig: any = {
      host: this.config.ssh.host,
      port: this.config.ssh.port || 22,
      username: this.config.ssh.username,
    }

    if (this.config.ssh.password) {
      sshConfig.password = this.config.ssh.password
    } else if (this.config.ssh.privateKey) {
      const keyPath = this.config.ssh.privateKey.replace('~', os.homedir())
      sshConfig.privateKeyPath = keyPath

      if (this.config.ssh.passphrase) {
        sshConfig.passphrase = this.config.ssh.passphrase
      }
    } else {
      // Default to ~/.ssh/id_rsa
      const defaultKeyPath = path.join(os.homedir(), '.ssh', 'id_rsa')
      try {
        await fs.access(defaultKeyPath)
        sshConfig.privateKeyPath = defaultKeyPath
      } catch {
        // No default key found, connection may fail
      }
    }

    const { hostVerifier, takeError } = createHostVerifier({
      host: this.config.ssh.host,
      port: this.config.ssh.port || 22,
      knownHostsPath: this.config.ssh.knownHostsPath,
      hostKeyChecking: this.config.ssh.hostKeyChecking,
    })
    sshConfig.hostVerifier = hostVerifier

    try {
      await this.ssh.connect(sshConfig)
    } catch (error) {
      // ssh2 only says "Host denied"; throw the reason and fingerprint instead.
      throw takeError() ?? error
    }
  }

  /**
   * Disconnect from SSH server
   */
  private disconnect(): void {
    if (this.ssh.isConnected()) {
      this.ssh.dispose()
    }
  }

  /**
   * Get the WP-CLI command to use
   */
  private getWpCliCommand(): string {
    return this.config.wpCliPath || 'wp'
  }

  /**
   * Export database on remote server and download it
   */
  async generateDumpSQL(options: DumpOptions = {}): Promise<string> {
    const tables = validateTableNames(options.tables, 'tables')
    const excludeTables = validateTableNames(options.excludeTables, 'excludeTables')
    const localTempFile = path.join(os.tmpdir(), `stratawp-db-${Date.now()}.sql`)
    let remoteTempFile: string | undefined

    try {
      await this.connect()

      // The dump holds the whole database, so it goes in a private file in the
      // user's home, never a predictable name in a shared /tmp.
      const created = await this.ssh.execCommand(REMOTE_MKTEMP)
      remoteTempFile = created.stdout.trim()
      if (created.code !== 0 || !isSafeRemotePath(remoteTempFile)) {
        remoteTempFile = undefined
        throw new Error(
          `Failed to create a private temp file on the server: ${created.stderr || created.stdout}`
        )
      }

      const exportResult = await this.ssh.execCommand(
        buildExportCommand({
          wpPath: this.config.wpPath,
          wpCli: this.getWpCliCommand(),
          remoteFile: remoteTempFile,
          tables,
          excludeTables,
        })
      )

      if (exportResult.code !== 0) {
        throw new Error(`Failed to export database: ${exportResult.stderr || exportResult.stdout}`)
      }

      // Download the dump file via SFTP
      await this.ssh.getFile(localTempFile, remoteTempFile)

      return await fs.readFile(localTempFile, 'utf8')
    } finally {
      if (remoteTempFile && this.ssh.isConnected()) {
        await this.ssh.execCommand(`rm -f -- ${shellQuote(remoteTempFile)}`).catch(() => undefined)
      }
      await fs.unlink(localTempFile).catch(() => undefined)
      this.disconnect()
    }
  }

  /**
   * Export database to a local file
   */
  async dumpToFile(filepath: string, options: DumpOptions = {}): Promise<void> {
    const sql = await this.generateDumpSQL(options)

    if (options.compress || filepath.endsWith('.gz')) {
      const zlib = await import('zlib')
      const { promisify } = await import('util')
      const gzip = promisify(zlib.gzip)
      const compressed = await gzip(Buffer.from(sql, 'utf8'))
      await fs.writeFile(filepath, compressed)
    } else {
      await fs.writeFile(filepath, sql, 'utf8')
    }
  }

  /**
   * Test the SSH connection and WP-CLI availability
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      await this.connect()

      // Test WP-CLI is available
      const wpCli = this.getWpCliCommand()
      const testResult = await this.ssh.execCommand(
        `cd -- ${shellQuote(this.config.wpPath)} && ${wpCli} --version`
      )

      this.disconnect()

      if (testResult.code === 0) {
        return {
          success: true,
          message: `Connected successfully. WP-CLI version: ${testResult.stdout.trim()}`,
        }
      } else {
        return {
          success: false,
          message: `Connected but WP-CLI not available: ${testResult.stderr}`,
        }
      }
    } catch (error) {
      return {
        success: false,
        message: `Connection failed: ${error instanceof Error ? error.message : String(error)}`,
      }
    }
  }
}
