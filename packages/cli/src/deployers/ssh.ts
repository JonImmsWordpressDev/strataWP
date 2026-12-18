/**
 * SSH/Rsync Deployer
 * Handles deployment to VPS/cloud servers with SSH access
 */

import { BaseDeployer, DEFAULT_KEEP_BACKUPS } from './base'
import type { DeployOptions, PostDeployResult, ValidationCheck } from './base'
import type { FileRecord } from '../utils/file-filter'
import { NodeSSH, type Config as SSHConfig } from 'node-ssh'
import path from 'path'
import fs from 'fs-extra'
import pLimit from 'p-limit'
import { execa } from 'execa'
import { HostKeyError, createHostVerifier } from '@stratawp/sync'
import type { EnvironmentConfig } from '../utils/deploy-config'

/**
 * The ssh command rsync runs (-e). Host keys are always checked: the SSH
 * connection made before rsync has already verified (or, with accept-new,
 * recorded) the server's key in the same known_hosts file.
 */
export function rsyncSshCommand(
  config: Pick<EnvironmentConfig, 'port' | 'privateKey' | 'knownHostsPath' | 'hostKeyChecking'>
): string {
  // rsync splits this string itself and runs ssh without a shell, so nothing in
  // it expands; double quotes only keep a path with spaces in one argument.
  let command = `ssh -p ${config.port || 22}`

  if (config.privateKey) {
    const keyPath = config.privateKey.replace('~', process.env.HOME || '')
    command += ` -i "${keyPath}"`
  }

  command += ` -o StrictHostKeyChecking=${config.hostKeyChecking === 'accept-new' ? 'accept-new' : 'yes'}`

  if (config.knownHostsPath) {
    command += ` -o UserKnownHostsFile="${config.knownHostsPath.replace('~', process.env.HOME || '')}"`
  }

  return command
}

/** Quote a value for a POSIX shell: single quotes, with embedded ones closed and escaped. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** Quote a value as a PHP single-quoted string literal. */
export function phpQuote(value: string): string {
  return `'${value.replace(/[\\']/g, (char) => `\\${char}`)}'`
}

/**
 * Shell code that creates a private temp file (mode 600) under the remote
 * user's home and prints its path, so remote scripts never sit at a
 * predictable path in a shared /tmp.
 */
export const REMOTE_MKTEMP = 'mktemp "$HOME/.stratawp-tmp.XXXXXXXXXX"'

export class SSHDeployer extends BaseDeployer {
  private ssh: NodeSSH
  private rsyncAvailable: boolean = false
  private home: string | null | undefined

  constructor(config: any) {
    super(config)
    this.ssh = new NodeSSH()
  }

  /**
   * Connect to SSH server
   */
  async connect(): Promise<void> {
    try {
      const sshConfig: SSHConfig = {
        host: this.config.host,
        port: this.config.port || 22,
        username: this.config.username,
      }

      // Support password or private key authentication
      if (this.config.password) {
        sshConfig.password = this.config.password
      } else if (this.config.privateKey) {
        const keyPath = this.config.privateKey.replace('~', process.env.HOME || '')
        sshConfig.privateKeyPath = keyPath

        // Support optional passphrase
        if (this.config.passphrase) {
          sshConfig.passphrase = this.config.passphrase
        }
      } else {
        // Default to ~/.ssh/id_rsa
        const defaultKeyPath = path.join(process.env.HOME || '', '.ssh', 'id_rsa')
        if (await fs.pathExists(defaultKeyPath)) {
          sshConfig.privateKeyPath = defaultKeyPath
        }
      }

      const { hostVerifier, takeError } = createHostVerifier({
        host: this.config.host,
        port: this.config.port || 22,
        knownHostsPath: this.config.knownHostsPath,
        hostKeyChecking: this.config.hostKeyChecking,
      })
      sshConfig.hostVerifier = hostVerifier

      try {
        await this.ssh.connect(sshConfig)
      } catch (error) {
        // ssh2 only says "Host denied"; throw the reason and fingerprint instead.
        throw takeError() ?? error
      }
      this.isConnected = true

      // Check if rsync is available on remote
      await this.checkRsyncAvailability()
    } catch (error) {
      this.isConnected = false
      if (error instanceof HostKeyError) throw error
      throw new Error(
        `Failed to connect to SSH server: ${error instanceof Error ? error.message : 'Unknown error'}`
      )
    }
  }

  /**
   * Check if rsync is available on both local and remote
   */
  private async checkRsyncAvailability(): Promise<void> {
    try {
      // Check local rsync
      await execa('which', ['rsync'])

      // Check remote rsync
      const result = await this.ssh.execCommand('which rsync')
      this.rsyncAvailable = result.code === 0
    } catch {
      this.rsyncAvailable = false
    }
  }

  /**
   * Disconnect from SSH server
   */
  async disconnect(): Promise<void> {
    try {
      if (this.ssh.isConnected()) {
        this.ssh.dispose()
      }
      this.isConnected = false
      this.home = undefined
    } catch (error) {
      // Ignore disconnect errors
    }
  }

  /**
   * Test connection
   */
  async testConnection(): Promise<boolean> {
    try {
      await this.connect()

      // Test we can execute a command and access the remote path
      const result = await this.ssh.execCommand(
        `test -d ${shellQuote(this.config.remotePath)} && echo "exists"`
      )

      await this.disconnect()
      return result.stdout.includes('exists') || result.code === 0
    } catch (error) {
      // A host key problem needs the user's attention, not a generic "failed".
      if (error instanceof HostKeyError) throw error
      return false
    }
  }

  /**
   * Upload a single file via SFTP
   */
  async uploadFile(localPath: string, remotePath: string): Promise<void> {
    // Ensure remote directory exists
    const remoteDir = path.posix.dirname(remotePath)
    await this.createDirectory(remoteDir)

    await this.ssh.putFile(localPath, remotePath)
  }

  /**
   * Upload multiple files
   * Uses rsync for bulk uploads when available, falls back to SFTP
   */
  async uploadFiles(files: FileRecord[]): Promise<void> {
    if (files.length === 0) return

    // Use rsync if enabled and available
    if (this.config.rsync?.enabled && this.rsyncAvailable) {
      await this.uploadWithRsync(files)
    } else {
      await this.uploadWithSFTP(files)
    }
  }

  /**
   * Upload files using rsync
   * Includes proper SSH key and port handling
   */
  private async uploadWithRsync(files: FileRecord[]): Promise<void> {
    // Get local base path (common parent directory of all files)
    const localBasePath = process.cwd()

    const sshCommand = rsyncSshCommand(this.config)

    // Build rsync arguments
    const args: string[] = [
      '-avz', // archive, verbose, compress
      '--progress',
      '-e',
      sshCommand,
    ]

    // Add exclude-from file if specified
    if (this.config.rsync?.excludeFrom) {
      args.push(`--exclude-from=${this.config.rsync.excludeFrom}`)
    }

    // No --delete: with --files-from it deletes nothing. Files removed locally are
    // deleted explicitly by deploy() (deleteRemoved), from the last deploy's record.

    // Create a temp file with the file list for --files-from
    const tmpFileList = path.join(process.env.TMPDIR || '/tmp', `stratawp-rsync-${Date.now()}.txt`)
    const relativePaths = files.map((f) => f.relativePath).join('\n')
    await fs.writeFile(tmpFileList, relativePaths)

    try {
      args.push(`--files-from=${tmpFileList}`)
      args.push(localBasePath + '/')
      args.push(`${this.config.username}@${this.config.host}:${this.config.remotePath}/`)

      // Execute rsync
      await execa('rsync', args, {
        stdio: 'pipe',
      })

      // Notify progress as complete
      this.notifyProgress({
        current: files.length,
        total: files.length,
      })
    } finally {
      // Clean up temp file
      await fs.remove(tmpFileList)
    }
  }

  /**
   * Upload files using SFTP (fallback)
   */
  private async uploadWithSFTP(files: FileRecord[]): Promise<void> {
    // SSH can handle multiple concurrent uploads
    const limit = pLimit(5)
    const totalFiles = files.length
    let completedFiles = 0

    const uploadPromises = files.map((file) =>
      limit(async () => {
        await this.uploadFile(file.localPath, file.remotePath)
        completedFiles++

        this.notifyProgress({
          current: completedFiles,
          total: totalFiles,
          currentFile: file.relativePath,
        })
      })
    )

    await Promise.all(uploadPromises)
  }

  /**
   * Delete a file from remote
   */
  async deleteFile(remotePath: string): Promise<void> {
    try {
      await this.ssh.execCommand(`rm -f -- ${shellQuote(remotePath)}`)
    } catch (error) {
      // Ignore if file doesn't exist
    }
  }

  /**
   * Delete multiple files
   */
  async deleteFiles(remotePaths: string[]): Promise<void> {
    if (remotePaths.length === 0) return

    // Batch delete in chunks to avoid command line length limits
    const chunkSize = 100
    for (let i = 0; i < remotePaths.length; i += chunkSize) {
      const chunk = remotePaths.slice(i, i + chunkSize)
      const quotedPaths = chunk.map(shellQuote).join(' ')
      await this.ssh.execCommand(`rm -f -- ${quotedPaths}`)
    }
  }

  /**
   * Create a backup of the remote directory
   */
  async createBackup(): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5)
    const backupName = `backup-${timestamp}`
    const parentDir = path.posix.dirname(this.config.remotePath)
    const backupDir = await this.currentBackupDir()
    const backupPath = path.posix.join(backupDir, backupName)

    try {
      // Check if source exists
      const exists = await this.pathExists(this.config.remotePath)
      if (exists) {
        // Use cp -r to create a backup
        const result = await this.ssh.execCommand(
          `mkdir -p -- ${shellQuote(backupDir)} && cp -r -- ${shellQuote(this.config.remotePath)} ${shellQuote(backupPath)}`,
          { cwd: parentDir }
        )

        if (result.code !== 0) {
          throw new Error(result.stderr || 'Failed to create backup')
        }
      }

      return backupPath
    } catch (error) {
      throw new Error(
        `Failed to create backup: ${error instanceof Error ? error.message : 'Unknown error'}`
      )
    }
  }

  /**
   * The remote user's home directory, read once per connection. Null when it
   * cannot be read, and backups then stay in the old location.
   */
  private async remoteHome(): Promise<string | null> {
    if (this.home !== undefined) return this.home
    try {
      const result = await this.ssh.execCommand('printf %s "$HOME"')
      const home = result.code === 0 ? result.stdout.trim() : ''
      this.home = home.startsWith('/') ? home.replace(/\/+$/, '') || '/' : null
    } catch {
      this.home = null
    }
    return this.home
  }

  /** Where new backups go: `backupPath`, or `~/.stratawp-backups/<slug>`. */
  async currentBackupDir(): Promise<string> {
    return this.backupDir(await this.remoteHome())
  }

  /** Where new backups go, and the old location inside the web root still read for rollback. */
  async backupLocations(): Promise<{ current: string; legacy: string }> {
    return { current: await this.currentBackupDir(), legacy: this.legacyBackupDir() }
  }

  /** Every directory backups are read from: the current one, then the old one inside the web root. */
  private async backupDirs(): Promise<string[]> {
    const current = await this.currentBackupDir()
    const legacy = this.legacyBackupDir()
    return legacy === current ? [current] : [current, legacy]
  }

  /**
   * Restore the theme directory from one of this theme's backups, in the
   * backup directory or in the old location inside the web root.
   *
   * The backup is copied into a staging folder next to the theme first (the
   * backup directory may be on another filesystem), and only then swapped in
   * with renames in the theme's own parent directory, so a failed copy leaves
   * the live theme untouched. The replaced theme is then moved into the backup
   * directory as `backup-<timestamp>-before-rollback`, so a rollback can itself
   * be undone.
   */
  async restoreBackup(backupPath: string): Promise<void> {
    await this.rollbackTo(backupPath)
  }

  async rollbackTo(backupPath: string): Promise<{ previousPath: string | null }> {
    const dirs = await this.backupDirs()
    const backupDir = dirs[0]
    const name = path.posix.basename(backupPath)
    if (!dirs.includes(path.posix.dirname(backupPath)) || !/^backup-[A-Za-z0-9._-]+$/.test(name)) {
      throw new Error(`Failed to restore backup: not a backup of this theme: ${backupPath}`)
    }

    const target = this.config.remotePath.replace(/\/+$/, '')
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5)
    const parent = path.posix.dirname(target)
    const stage = path.posix.join(parent, `.stratawp-rollback-${timestamp}`)
    const aside = path.posix.join(parent, `.stratawp-rollback-${timestamp}-previous`)
    const keep = path.posix.join(backupDir, `backup-${timestamp}-before-rollback`)

    const script = [
      `src=${shellQuote(backupPath)}; target=${shellQuote(target)}; stage=${shellQuote(stage)}; aside=${shellQuote(aside)}; dir=${shellQuote(backupDir)}; keep=${shellQuote(keep)}`,
      'if [ ! -d "$src" ]; then echo "Backup not found: $src" >&2; exit 3; fi',
      'rm -rf "$stage"',
      'if ! cp -a "$src" "$stage"; then rm -rf "$stage"; echo "Could not copy the backup; the theme was not changed" >&2; exit 4; fi',
      'moved=""',
      'if [ -e "$target" ]; then',
      '  if ! mv "$target" "$aside"; then rm -rf "$stage"; echo "Could not move the current theme aside; the theme was not changed" >&2; exit 5; fi',
      '  touch "$aside"; moved=1',
      'fi',
      'if ! mv "$stage" "$target"; then',
      '  if [ -n "$moved" ]; then mv "$aside" "$target"; fi',
      '  rm -rf "$stage"; echo "Could not move the restored theme into place; the current theme was put back" >&2; exit 6',
      'fi',
      'if [ -z "$moved" ]; then echo "kept="; exit 0; fi',
      'if mkdir -p "$dir" && mv "$aside" "$keep"; then echo "kept=$keep"; else',
      '  echo "Could not move the replaced theme into $dir; it is still at $aside" >&2; echo "kept=$aside"',
      'fi',
    ].join('\n')

    const result = await this.ssh.execCommand(`sh -c ${shellQuote(script)}`)
    if (result.code !== 0) {
      throw new Error(`Failed to restore backup: ${result.stderr.trim() || 'unknown error'}`)
    }

    const kept = /kept=(.*)/.exec(result.stdout)?.[1]?.trim()
    return { previousPath: kept ? kept : null }
  }

  /**
   * List backups
   */
  async listBackups(): Promise<Array<{ id: string; path: string; created: number }>> {
    const backups: Array<{ id: string; path: string; created: number }> = []

    for (const backupDir of await this.backupDirs()) {
      backups.push(...(await this.listBackupsIn(backupDir)))
    }

    return backups.sort((a, b) => b.created - a.created)
  }

  private async listBackupsIn(
    backupDir: string
  ): Promise<Array<{ id: string; path: string; created: number }>> {
    const backups: Array<{ id: string; path: string; created: number }> = []

    try {
      // List directories that start with 'backup-'
      const result = await this.ssh.execCommand(
        `find ${shellQuote(backupDir)} -maxdepth 1 -type d -name 'backup-*' -printf '%T@ %p\\n' 2>/dev/null || ls -d -- ${shellQuote(backupDir)}/backup-* 2>/dev/null`
      )

      if (result.stdout) {
        const lines = result.stdout.trim().split('\n').filter(Boolean)

        for (const line of lines) {
          // Handle find output format: "timestamp path"
          const parts = line.split(' ')
          if (parts.length >= 2) {
            const timestamp = parseFloat(parts[0])
            const fullPath = parts.slice(1).join(' ')
            const name = path.posix.basename(fullPath)

            backups.push({
              id: name,
              path: fullPath,
              created: isNaN(timestamp) ? Date.now() : timestamp * 1000,
            })
          } else {
            // Handle ls output format: just path
            const name = path.posix.basename(line)
            backups.push({
              id: name,
              path: line,
              created: Date.now(),
            })
          }
        }
      }
    } catch (error) {
      // Return empty array if we can't list backups
    }

    return backups
  }

  /**
   * Cleanup old backups, keeping the most recent N
   * Returns the number of backups removed
   */
  async cleanupOldBackups(keepLast: number = DEFAULT_KEEP_BACKUPS): Promise<number> {
    const backups = await this.listBackups()
    const toDelete = backups.slice(keepLast)

    for (const backup of toDelete) {
      try {
        await this.ssh.execCommand(`rm -rf -- ${shellQuote(backup.path)}`)
      } catch {
        // Continue cleanup even if individual deletion fails
      }
    }

    return toDelete.length
  }

  /**
   * Check if a path exists on remote
   */
  async pathExists(remotePath: string): Promise<boolean> {
    try {
      const result = await this.ssh.execCommand(`test -e ${shellQuote(remotePath)}`)
      return result.code === 0
    } catch (error) {
      return false
    }
  }

  /**
   * Create a directory on remote (with parents)
   */
  async createDirectory(remotePath: string): Promise<void> {
    try {
      await this.ssh.execCommand(`mkdir -p -- ${shellQuote(remotePath)}`)
    } catch (error) {
      // Ignore if directory already exists
    }
  }

  /**
   * Execute a command on remote server
   * Useful for WP-CLI commands and post-deploy hooks
   */
  async executeCommand(command: string): Promise<string> {
    if (!this.isConnected) {
      throw new Error('Not connected to SSH server')
    }

    const result = await this.ssh.execCommand(command, {
      cwd: this.config.remotePath,
    })

    if (result.code !== 0) {
      throw new Error(result.stderr || `Command failed with code ${result.code}`)
    }

    return result.stdout
  }

  /**
   * Execute a command on remote server (non-throwing variant)
   * Returns result even if command fails — useful for optional post-deploy steps
   */
  private async execCommandSafe(
    command: string,
    cwd?: string
  ): Promise<{ success: boolean; stdout: string; stderr: string }> {
    try {
      const result = await this.ssh.execCommand(command, {
        cwd: cwd || this.config.remotePath,
      })
      return {
        success: result.code === 0,
        stdout: result.stdout,
        stderr: result.stderr,
      }
    } catch (error) {
      return {
        success: false,
        stdout: '',
        stderr: error instanceof Error ? error.message : 'Unknown error',
      }
    }
  }

  /**
   * Check if WP-CLI is available on the remote server
   */
  private async isWpCliAvailable(): Promise<boolean> {
    const result = await this.execCommandSafe('which wp')
    return result.success
  }

  /**
   * Flushes the WordPress object cache and transients with WP-CLI. Needs a connection. Returns
   * false when WP-CLI is missing or the command fails; never throws.
   */
  async flushWordPressCache(): Promise<boolean> {
    if (!(await this.isWpCliAvailable())) return false
    const flushResult = await this.execCommandSafe(
      `cd -- ${shellQuote(this.getWpRootPath())} && wp cache flush && wp transient delete --all`
    )
    return flushResult.success
  }

  /**
   * Post-deploy lifecycle hook
   * Flushes WordPress cache, resets OPcache, cleans up old backups,
   * and runs any user-defined WP-CLI commands.
   */
  override async postDeploy(options: DeployOptions): Promise<PostDeployResult> {
    const postDeployConfig = options.postDeploy || this.config.postDeploy || {}
    const wpRootPath = this.getWpRootPath()
    const result: PostDeployResult = {
      cacheCleared: false,
      opcacheReset: false,
      backupsCleanedUp: 0,
      customCommands: [],
    }

    // 1. Flush WordPress cache (default: true)
    if (postDeployConfig.clearCache !== false) {
      result.cacheCleared = await this.flushWordPressCache()
    }

    // 2. Reset PHP OPcache (default: true)
    if (postDeployConfig.resetOpcache !== false) {
      // Write the reset script to a private temp file (quoted heredoc, so
      // nothing in it expands), run it from the WordPress root, remove it.
      const execResult = await this.execCommandSafe(
        `f=$(${REMOTE_MKTEMP}) || exit 1
cat > "$f" << 'STRATAWP_EOF'
<?php
if (function_exists('opcache_reset')) {
  opcache_reset();
  echo 'OPcache reset successfully';
} else {
  echo 'OPcache not available';
}
STRATAWP_EOF
(cd -- ${shellQuote(wpRootPath)} && php "$f" 2>/dev/null); status=$?
rm -f -- "$f"
exit $status`
      )
      result.opcacheReset = execResult.success && execResult.stdout.includes('reset successfully')
    }

    // 3. Cleanup old backups
    const keepLast = options.keepBackups ?? this.config.backup?.keepLast ?? DEFAULT_KEEP_BACKUPS
    if (keepLast > 0) {
      result.backupsCleanedUp = await this.cleanupOldBackups(keepLast)
    }

    // 4. Run user-defined WP-CLI commands
    if (postDeployConfig.wpCliCommands && postDeployConfig.wpCliCommands.length > 0) {
      const hasWpCli = await this.isWpCliAvailable()
      if (hasWpCli) {
        for (const command of postDeployConfig.wpCliCommands) {
          const cmdResult = await this.execCommandSafe(
            `cd -- ${shellQuote(wpRootPath)} && ${command}`
          )
          result.customCommands.push({
            command,
            success: cmdResult.success,
            output: cmdResult.stdout || cmdResult.stderr,
          })
        }
      }
    }

    return result
  }

  /**
   * Post-deploy validation
   * Checks critical theme files exist, WordPress health via WP-CLI,
   * and optionally checks site HTTP response
   */
  override async validate(): Promise<{
    success: boolean
    checks: ValidationCheck[]
  }> {
    const checks: ValidationCheck[] = []
    const wpRootPath = this.getWpRootPath()

    // 1. Check critical theme files exist
    const criticalFiles = ['style.css', 'index.php']
    for (const file of criticalFiles) {
      const remotePath = path.posix.join(this.config.remotePath, file)
      const exists = await this.pathExists(remotePath)
      checks.push({
        name: `File: ${file}`,
        passed: exists,
        message: exists ? 'exists' : 'missing on remote',
      })
    }

    // 2. Check theme.json exists (FSE themes)
    const themeJsonPath = path.posix.join(this.config.remotePath, 'theme.json')
    const themeJsonExists = await this.pathExists(themeJsonPath)
    if (themeJsonExists) {
      checks.push({
        name: 'File: theme.json',
        passed: true,
        message: 'exists',
      })
    }

    // 3. WordPress health check via WP-CLI
    const hasWpCli = await this.isWpCliAvailable()
    if (hasWpCli) {
      const wpCheck = await this.execCommandSafe(
        `cd -- ${shellQuote(wpRootPath)} && wp eval "echo 'OK';"`
      )
      checks.push({
        name: 'WordPress loads',
        passed: wpCheck.success && wpCheck.stdout.includes('OK'),
        message: wpCheck.success ? 'healthy' : (wpCheck.stderr || 'unknown error').slice(0, 100),
      })
    }

    // 4. HTTP health check if remote URL configured
    if (this.config.database?.remoteUrl) {
      const urlCheck = await this.execCommandSafe(
        `curl -sL -o /dev/null -w "%{http_code}" -- ${shellQuote(this.config.database.remoteUrl)} 2>/dev/null`
      )
      const statusCode = urlCheck.stdout.trim()
      const isHealthy = statusCode === '200' || statusCode === '301' || statusCode === '302'
      checks.push({
        name: 'Site responds',
        passed: isHealthy,
        message: `HTTP ${statusCode}`,
      })
    }

    return {
      success: checks.every((c) => c.passed),
      checks,
    }
  }

  /** Create a private remote temp file with mktemp and return its path. */
  private async remoteTempFile(): Promise<string> {
    const result = await this.execCommandSafe(REMOTE_MKTEMP)
    const tmpPath = result.stdout.trim()
    if (!result.success || !tmpPath.startsWith('/') || tmpPath.includes('\n')) {
      throw new Error(`Could not create a remote temp file: ${result.stderr || 'mktemp failed'}`)
    }
    return tmpPath
  }

  /**
   * Sync an FSE template from local content to remote database via WP-CLI
   * Uses wp eval-file to safely update post content without shell escaping issues
   */
  async syncTemplate(
    templateContent: string,
    templateSlug: string,
    wpRootPath: string
  ): Promise<{ success: boolean; message: string }> {
    if (!this.isConnected) {
      throw new Error('Not connected to SSH server')
    }

    const timestamp = Date.now()
    const localTmpPath = path.join(
      process.env.TMPDIR || '/tmp',
      `stratawp-template-${timestamp}.html`
    )
    const localPhpPath = path.join(
      process.env.TMPDIR || '/tmp',
      `stratawp-template-update-${timestamp}.php`
    )
    // Private remote temp files (mode 600 under the deploy user's home), so
    // another user on the server cannot predict, read or replace them.
    const remoteTmpPaths: string[] = []

    try {
      const remoteTmpPath = await this.remoteTempFile()
      remoteTmpPaths.push(remoteTmpPath)
      const remotePhpPath = await this.remoteTempFile()
      remoteTmpPaths.push(remotePhpPath)

      // 1. Write content to local temp file
      await fs.writeFile(localTmpPath, templateContent)

      // 2. Upload content file to remote
      await this.ssh.putFile(localTmpPath, remoteTmpPath)

      // 3. Find the remote template ID for this slug
      const listResult = await this.execCommandSafe(
        `cd -- ${shellQuote(wpRootPath)} && wp post list --post_type=wp_template --fields=ID,post_name --format=csv 2>/dev/null`
      )

      if (!listResult.success) {
        return {
          success: false,
          message: 'Failed to list remote templates',
        }
      }

      // Parse CSV output to find the template
      const lines = listResult.stdout.trim().split('\n').filter(Boolean)
      let remoteId: string | null = null

      for (const line of lines) {
        const cleanLine = line.replace(/\r/g, '')
        // Match either "id,slug" or "id,theme//slug"
        if (cleanLine.endsWith(`,${templateSlug}`) || cleanLine.includes(`//${templateSlug}`)) {
          remoteId = cleanLine.split(',')[0].trim()
          break
        }
      }

      if (!remoteId || !/^\d+$/.test(remoteId)) {
        return {
          success: false,
          message: `Template '${templateSlug}' not found on remote`,
        }
      }

      // 4. Create PHP updater script and upload it
      const phpScript = `<?php
$content = file_get_contents(${phpQuote(remoteTmpPath)});
if ($content === false) {
  echo 'ERROR: Could not read template file';
  exit(1);
}
$result = wp_update_post([
  'ID' => ${remoteId},
  'post_content' => $content,
], true);
if (is_wp_error($result)) {
  echo 'ERROR: ' . $result->get_error_message();
  exit(1);
}
echo 'OK: Updated template ID ' . $result;
`
      await fs.writeFile(localPhpPath, phpScript)
      await this.ssh.putFile(localPhpPath, remotePhpPath)

      // 5. Execute the updater via wp eval-file
      const updateResult = await this.execCommandSafe(
        `cd -- ${shellQuote(wpRootPath)} && wp eval-file ${shellQuote(remotePhpPath)}`
      )

      if (updateResult.success && updateResult.stdout.includes('OK')) {
        return { success: true, message: updateResult.stdout.trim() }
      } else {
        return {
          success: false,
          message: updateResult.stderr || updateResult.stdout || 'Unknown error',
        }
      }
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Unknown error',
      }
    } finally {
      // Always cleanup local temp files
      await fs.remove(localTmpPath).catch(() => {})
      await fs.remove(localPhpPath).catch(() => {})
      // Remove the remote temp files
      if (remoteTmpPaths.length > 0) {
        await this.execCommandSafe(`rm -f -- ${remoteTmpPaths.map(shellQuote).join(' ')}`).catch(
          () => {}
        )
      }
    }
  }

  /**
   * List all FSE templates on remote via WP-CLI
   */
  async listRemoteTemplates(wpRootPath: string): Promise<Array<{ id: string; slug: string }>> {
    const result = await this.execCommandSafe(
      `cd -- ${shellQuote(wpRootPath)} && wp post list --post_type=wp_template --fields=ID,post_name --format=csv 2>/dev/null`
    )

    if (!result.success) return []

    const templates: Array<{ id: string; slug: string }> = []
    const lines = result.stdout.trim().split('\n').filter(Boolean)

    // Skip CSV header
    for (let i = 1; i < lines.length; i++) {
      const cleanLine = lines[i].replace(/\r/g, '')
      const commaIdx = cleanLine.indexOf(',')
      if (commaIdx > 0) {
        const id = cleanLine.substring(0, commaIdx).trim()
        let slug = cleanLine.substring(commaIdx + 1).trim()
        // Strip theme prefix (e.g. "theme-name//front-page" → "front-page")
        const slashIdx = slug.indexOf('//')
        if (slashIdx >= 0) {
          slug = slug.substring(slashIdx + 2)
        }
        templates.push({ id, slug })
      }
    }

    return templates
  }
}
