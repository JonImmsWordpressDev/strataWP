import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { EnvironmentConfig } from '../../utils/deploy-config'

// Create hoisted mock functions - these are created before any imports
const { mockConnect, mockDispose, mockIsConnected, mockExecCommand, mockPutFile } = vi.hoisted(
  () => ({
    mockConnect: vi.fn(),
    mockDispose: vi.fn(),
    mockIsConnected: vi.fn(),
    mockExecCommand: vi.fn(),
    mockPutFile: vi.fn(),
  })
)

// Mock node-ssh using hoisted mocks
vi.mock('node-ssh', () => {
  class MockNodeSSH {
    connect = mockConnect
    dispose = mockDispose
    isConnected = mockIsConnected
    execCommand = mockExecCommand
    putFile = mockPutFile
  }
  return { NodeSSH: MockNodeSSH }
})

// Mock execa
vi.mock('execa', () => ({
  execa: vi.fn().mockRejectedValue(new Error('rsync not available')),
}))

// Mock fs-extra
vi.mock('fs-extra', () => ({
  default: {
    pathExists: vi.fn().mockResolvedValue(true),
    writeFile: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  },
}))

// Import after mocks
import { execFileSync } from 'child_process'
import fs from 'fs-extra'
import { SSHDeployer, shellQuote, phpQuote, REMOTE_MKTEMP } from '../ssh.js'
import { resolveBackupDir, legacyBackupDir } from '../base.js'

/** A hostile file name: command substitution, a backtick, a quote and a space. */
const HOSTILE = "/var/www/a$(touch pwned) `id` it's.css"

/** The words a POSIX shell makes of `command` after its first `skip` words, without running it. */
function shellArgs(command: string, skip: number): string[] {
  const rest = command.split(' ').slice(skip).join(' ')
  return execFileSync('sh', ['-c', `printf '%s\\0' ${rest}`], { encoding: 'utf8' })
    .split('\0')
    .slice(0, -1)
}

describe('SSHDeployer', () => {
  let deployer: SSHDeployer
  let config: EnvironmentConfig

  beforeEach(() => {
    vi.clearAllMocks()

    config = {
      type: 'ssh',
      host: 'example.com',
      port: 22,
      username: 'deploy',
      password: 'secret',
      remotePath: '/var/www/html/wp-content/themes/my-theme',
      buildBefore: false,
    }

    deployer = new SSHDeployer(config)

    // Default mock implementations
    mockConnect.mockResolvedValue(undefined)
    mockIsConnected.mockReturnValue(true)
    mockExecCommand.mockResolvedValue({ code: 0, stdout: '', stderr: '' })
    mockPutFile.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('connect', () => {
    it('should connect with password authentication', async () => {
      await deployer.connect()

      expect(mockConnect).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'example.com',
          port: 22,
          username: 'deploy',
          password: 'secret',
        })
      )
    })

    it('should connect with private key authentication', async () => {
      const keyConfig: EnvironmentConfig = {
        ...config,
        password: undefined,
        privateKey: '/home/user/.ssh/id_rsa',
      }
      const keyDeployer = new SSHDeployer(keyConfig)

      await keyDeployer.connect()

      expect(mockConnect).toHaveBeenCalledWith(
        expect.objectContaining({
          host: 'example.com',
          username: 'deploy',
          privateKeyPath: '/home/user/.ssh/id_rsa',
        })
      )
    })

    it('should throw error on connection failure', async () => {
      mockConnect.mockRejectedValue(new Error('Connection refused'))

      await expect(deployer.connect()).rejects.toThrow(
        'Failed to connect to SSH server: Connection refused'
      )
    })
  })

  describe('disconnect', () => {
    it('should dispose SSH connection', async () => {
      await deployer.connect()
      mockIsConnected.mockReturnValue(true)

      await deployer.disconnect()

      expect(mockDispose).toHaveBeenCalled()
    })

    it('should handle disconnect when not connected', async () => {
      mockIsConnected.mockReturnValue(false)

      await expect(deployer.disconnect()).resolves.not.toThrow()
    })
  })

  describe('testConnection', () => {
    it('should return true when connection succeeds and path exists', async () => {
      mockExecCommand.mockResolvedValue({
        code: 0,
        stdout: 'exists',
        stderr: '',
      })

      const result = await deployer.testConnection()

      expect(result).toBe(true)
    })

    it('should return false when connection fails', async () => {
      mockConnect.mockRejectedValue(new Error('Connection failed'))

      const result = await deployer.testConnection()

      expect(result).toBe(false)
    })
  })

  describe('uploadFile', () => {
    it('should create directory and upload file', async () => {
      await deployer.connect()
      await deployer.uploadFile(
        '/local/file.php',
        '/var/www/html/wp-content/themes/my-theme/file.php'
      )

      expect(mockExecCommand).toHaveBeenCalledWith(
        "mkdir -p -- '/var/www/html/wp-content/themes/my-theme'"
      )
      expect(mockPutFile).toHaveBeenCalledWith(
        '/local/file.php',
        '/var/www/html/wp-content/themes/my-theme/file.php'
      )
    })
  })

  describe('uploadFiles', () => {
    it('should upload multiple files via SFTP', async () => {
      await deployer.connect()

      const files = [
        {
          localPath: '/local/file1.php',
          remotePath: '/remote/file1.php',
          relativePath: 'file1.php',
          size: 100,
          hash: 'abc123',
          modified: 0,
        },
        {
          localPath: '/local/file2.php',
          remotePath: '/remote/file2.php',
          relativePath: 'file2.php',
          size: 200,
          hash: 'def456',
          modified: 0,
        },
      ]

      await deployer.uploadFiles(files)

      expect(mockPutFile).toHaveBeenCalledTimes(2)
    })

    it('should handle empty file list', async () => {
      await deployer.connect()
      await deployer.uploadFiles([])

      expect(mockPutFile).not.toHaveBeenCalled()
    })
  })

  describe('deleteFile', () => {
    it('should delete file using rm command', async () => {
      await deployer.connect()
      await deployer.deleteFile('/remote/file.php')

      expect(mockExecCommand).toHaveBeenCalledWith("rm -f -- '/remote/file.php'")
    })
  })

  describe('deleteFiles', () => {
    it('should delete multiple files', async () => {
      await deployer.connect()
      await deployer.deleteFiles(['/remote/file1.php', '/remote/file2.php'])

      expect(mockExecCommand).toHaveBeenCalledWith(
        "rm -f -- '/remote/file1.php' '/remote/file2.php'"
      )
    })

    it('should handle empty file list', async () => {
      await deployer.connect()
      mockExecCommand.mockClear() // Clear the rsync check call
      await deployer.deleteFiles([])

      // Should not call rm for empty list
      expect(mockExecCommand).not.toHaveBeenCalled()
    })
  })

  describe('createDirectory', () => {
    it('should create directory with parents', async () => {
      await deployer.connect()
      await deployer.createDirectory('/var/www/new/dir')

      expect(mockExecCommand).toHaveBeenCalledWith("mkdir -p -- '/var/www/new/dir'")
    })
  })

  describe('pathExists', () => {
    it('should return true when path exists', async () => {
      await deployer.connect()
      mockExecCommand.mockResolvedValue({ code: 0, stdout: '', stderr: '' })

      const exists = await deployer.pathExists('/var/www/html')

      expect(exists).toBe(true)
      expect(mockExecCommand).toHaveBeenCalledWith("test -e '/var/www/html'")
    })

    it('should return false when path does not exist', async () => {
      await deployer.connect()
      mockExecCommand.mockResolvedValue({ code: 1, stdout: '', stderr: '' })

      const exists = await deployer.pathExists('/nonexistent')

      expect(exists).toBe(false)
    })
  })

  /** Answer `printf %s "$HOME"` with `home`; other commands get `rest` (or success). */
  function remoteHome(home: string, rest?: (command: string) => unknown) {
    mockExecCommand.mockImplementation(async (command: string) => {
      if (command === 'printf %s "$HOME"') return { code: 0, stdout: home, stderr: '' }
      return (rest?.(command) as object) ?? { code: 0, stdout: '', stderr: '' }
    })
  }

  const legacyDir = '/var/www/html/wp-content/themes/.stratawp-backups/my-theme'
  const homeDir = '/home/deploy/.stratawp-backups/my-theme'

  describe('createBackup', () => {
    it("puts the backup in the SSH user's home, outside the web root", async () => {
      await deployer.connect()
      remoteHome('/home/deploy')

      const backupPath = await deployer.createBackup()

      expect(backupPath).toMatch(
        /^\/home\/deploy\/\.stratawp-backups\/my-theme\/backup-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/
      )
      expect(mockExecCommand).toHaveBeenLastCalledWith(
        `mkdir -p -- '${homeDir}' && cp -r -- '/var/www/html/wp-content/themes/my-theme' '${backupPath}'`,
        expect.any(Object)
      )
    })

    it('uses the configured backupPath, with ~ as the SSH home', async () => {
      deployer = new SSHDeployer({ ...config, backupPath: '~/backups/site-a/' })
      await deployer.connect()
      remoteHome('/home/deploy')

      const backupPath = await deployer.createBackup()

      expect(backupPath).toMatch(/^\/home\/deploy\/backups\/site-a\/backup-/)
    })

    it('uses an absolute backupPath as it is', async () => {
      deployer = new SSHDeployer({ ...config, backupPath: '/srv/backups/my-theme' })
      await deployer.connect()
      remoteHome('/home/deploy')

      const backupPath = await deployer.createBackup()

      expect(backupPath).toMatch(/^\/srv\/backups\/my-theme\/backup-/)
    })

    it('reads the home directory once per connection', async () => {
      await deployer.connect()
      remoteHome('/home/deploy')

      await deployer.createBackup()
      await deployer.createBackup()

      const homeReads = mockExecCommand.mock.calls.filter((c) => c[0] === 'printf %s "$HOME"')
      expect(homeReads).toHaveLength(1)
    })

    it('falls back to the old location when the home directory cannot be read', async () => {
      await deployer.connect()
      mockExecCommand.mockResolvedValue({ code: 0, stdout: '', stderr: '' })

      const backupPath = await deployer.createBackup()

      expect(backupPath.startsWith(`${legacyDir}/backup-`)).toBe(true)
    })

    it('should ignore a trailing slash on remotePath', async () => {
      deployer = new SSHDeployer({
        ...config,
        remotePath: '/var/www/html/wp-content/themes/my-theme/',
      })
      await deployer.connect()
      remoteHome('/home/deploy')

      const backupPath = await deployer.createBackup()

      expect(backupPath).toContain(`${homeDir}/backup-`)
    })

    it('should throw error when backup fails', async () => {
      await deployer.connect()
      remoteHome('/home/deploy', (command) =>
        command.startsWith('mkdir -p')
          ? { code: 1, stdout: '', stderr: 'Permission denied' }
          : undefined
      )

      await expect(deployer.createBackup()).rejects.toThrow('Failed to create backup')
    })
  })

  describe('restoreBackup', () => {
    const kept = `${homeDir}/backup-2026-12-15T05-00-00-before-rollback`

    it('copies the backup next to the theme, swaps it in with renames, then keeps the old theme as a backup', async () => {
      await deployer.connect()
      remoteHome('/home/deploy', () => ({ code: 0, stdout: `kept=${kept}\n`, stderr: '' }))

      const result = await deployer.rollbackTo(`${homeDir}/backup-2024-01-01`)

      const command = mockExecCommand.mock.calls.at(-1)?.[0] as string
      expect(command.startsWith("sh -c '")).toBe(true)
      expect(command).toContain(`src='\\''${homeDir}/backup-2024-01-01'\\''`)
      expect(command).toContain(`stage='\\''/var/www/html/wp-content/themes/.stratawp-rollback-`)
      expect(command).toContain('cp -a "$src" "$stage"')
      expect(command).toContain('mv "$target" "$aside"')
      expect(command).toContain('mv "$stage" "$target"')
      expect(command).toContain('mv "$aside" "$keep"')
      expect(command).toContain(`dir='\\''${homeDir}'\\''`)
      // The live theme is never deleted: it is moved aside and kept as a backup
      expect(command).not.toContain('rm -rf "$target"')
      expect(command).not.toContain('rm -rf "$aside"')
      expect(command.indexOf('cp -a')).toBeLessThan(command.indexOf('mv "$target"'))
      expect(command.indexOf('mv "$stage" "$target"')).toBeLessThan(
        command.indexOf('mv "$aside" "$keep"')
      )
      expect(result.previousPath).toBe(kept)
    })

    it('restores a backup from the old location inside the web root', async () => {
      await deployer.connect()
      remoteHome('/home/deploy', () => ({ code: 0, stdout: `kept=${kept}\n`, stderr: '' }))

      await deployer.rollbackTo(`${legacyDir}/backup-2024-01-01`)

      const command = mockExecCommand.mock.calls.at(-1)?.[0] as string
      expect(command).toContain(`src='\\''${legacyDir}/backup-2024-01-01'\\''`)
      // The replaced theme goes to the new location, not back into the web root
      expect(command).toContain(`dir='\\''${homeDir}'\\''`)
    })

    it('reports a failed restore with the remote error', async () => {
      await deployer.connect()
      remoteHome('/home/deploy', () => ({
        code: 4,
        stdout: '',
        stderr: 'Could not copy the backup; the theme was not changed',
      }))

      await expect(deployer.restoreBackup(`${homeDir}/backup-2024-01-01`)).rejects.toThrow(
        'the theme was not changed'
      )
    })

    it("refuses a path outside this theme's backup directories", async () => {
      await deployer.connect()
      remoteHome('/home/deploy')

      await expect(deployer.restoreBackup('/var/www/html/backup-2024-01-01')).rejects.toThrow(
        'not a backup of this theme'
      )
      await expect(deployer.restoreBackup(`${homeDir}/../other/backup-1`)).rejects.toThrow(
        'not a backup of this theme'
      )
      const scripts = mockExecCommand.mock.calls.filter((c) =>
        (c[0] as string).startsWith('sh -c ')
      )
      expect(scripts).toHaveLength(0)
    })
  })

  describe('restore script', () => {
    const tmp = () => execFileSync('mktemp', ['-d'], { encoding: 'utf8' }).trim()

    it('really swaps the theme and moves the replaced one into the backup directory', async () => {
      const root = tmp()
      const themes = `${root}/www/wp-content/themes`
      const home = `${root}/home`
      execFileSync('sh', [
        '-c',
        `mkdir -p "${themes}/my-theme" "${home}/.stratawp-backups/my-theme/backup-1" && echo new > "${themes}/my-theme/style.css" && echo old > "${home}/.stratawp-backups/my-theme/backup-1/style.css"`,
      ])
      deployer = new SSHDeployer({ ...config, remotePath: `${themes}/my-theme` })
      await deployer.connect()
      mockExecCommand.mockImplementation(async (command: string) => {
        if (command === 'printf %s "$HOME"') return { code: 0, stdout: home, stderr: '' }
        try {
          const stdout = execFileSync('sh', ['-c', command], { encoding: 'utf8' })
          return { code: 0, stdout, stderr: '' }
        } catch (error: any) {
          return { code: error.status ?? 1, stdout: '', stderr: String(error.stderr ?? '') }
        }
      })

      const { previousPath } = await deployer.rollbackTo(
        `${home}/.stratawp-backups/my-theme/backup-1`
      )

      const read = (f: string) => execFileSync('cat', [f], { encoding: 'utf8' }).trim()
      expect(read(`${themes}/my-theme/style.css`)).toBe('old')
      expect(previousPath).toMatch(
        new RegExp(`^${home}/\\.stratawp-backups/my-theme/backup-.*-before-rollback$`)
      )
      expect(read(`${previousPath}/style.css`)).toBe('new')
      // Nothing is left behind in the themes directory
      expect(execFileSync('ls', ['-A', themes], { encoding: 'utf8' }).trim()).toBe('my-theme')
      execFileSync('rm', ['-rf', root])
    })
  })

  describe('shellQuote', () => {
    it('single-quotes values and escapes embedded quotes', () => {
      expect(shellQuote("/a b/it's")).toBe("'/a b/it'\\''s'")
    })
  })

  describe('listBackups', () => {
    it('should list backup directories', async () => {
      await deployer.connect()
      mockExecCommand.mockResolvedValue({
        code: 0,
        stdout:
          '1704067200 /var/www/html/backup-2024-01-01\n1704153600 /var/www/html/backup-2024-01-02',
        stderr: '',
      })

      const backups = await deployer.listBackups()

      expect(backups).toHaveLength(2)
      expect(backups[0].id).toBe('backup-2024-01-02')
      expect(backups[1].id).toBe('backup-2024-01-01')
    })

    it('should return empty array when no backups exist', async () => {
      await deployer.connect()
      mockExecCommand.mockResolvedValue({ code: 0, stdout: '', stderr: '' })

      const backups = await deployer.listBackups()

      expect(backups).toEqual([])
    })

    it('reads the new and the old location, newest first', async () => {
      await deployer.connect()
      remoteHome('/home/deploy', (command) => {
        if (command.startsWith(`find '${homeDir}'`)) {
          return { code: 0, stdout: `1704153600 ${homeDir}/backup-2024-01-02\n`, stderr: '' }
        }
        if (command.startsWith(`find '${legacyDir}'`)) {
          return { code: 0, stdout: `1704067200 ${legacyDir}/backup-2024-01-01\n`, stderr: '' }
        }
        return undefined
      })

      const backups = await deployer.listBackups()

      expect(backups.map((b) => b.path)).toEqual([
        `${homeDir}/backup-2024-01-02`,
        `${legacyDir}/backup-2024-01-01`,
      ])
      const finds = mockExecCommand.mock.calls
        .map((c) => c[0] as string)
        .filter((c) => c.startsWith('find '))
      expect(finds).toHaveLength(2)
      expect(finds.some((c) => c.includes("find '/var/www/html/wp-content/themes' "))).toBe(false)
    })
  })

  describe('cleanupOldBackups', () => {
    it("deletes only this theme's older backups, in either location", async () => {
      await deployer.connect()
      remoteHome('/home/deploy', (command) => {
        if (command.startsWith(`find '${homeDir}'`)) {
          return {
            code: 0,
            stdout: `1704153600 ${homeDir}/backup-2024-01-02\n1704240000 ${homeDir}/backup-2024-01-03\n`,
            stderr: '',
          }
        }
        if (command.startsWith(`find '${legacyDir}'`)) {
          return { code: 0, stdout: `1704067200 ${legacyDir}/backup-2024-01-01\n`, stderr: '' }
        }
        return undefined
      })

      const removed = await deployer.cleanupOldBackups(2)

      expect(removed).toBe(1)
      const rmCalls = mockExecCommand.mock.calls
        .map((call) => call[0] as string)
        .filter((cmd) => cmd.startsWith('rm -rf'))
      expect(rmCalls).toEqual([`rm -rf -- '${legacyDir}/backup-2024-01-01'`])
    })

    it('keeps three backups by default', async () => {
      await deployer.connect()
      const listing = [1, 2, 3, 4, 5]
        .map((d) => `${1704067200 + d * 86400} ${homeDir}/backup-2024-01-0${d}`)
        .join('\n')
      remoteHome('/home/deploy', (command) =>
        command.startsWith(`find '${homeDir}'`)
          ? { code: 0, stdout: listing, stderr: '' }
          : undefined
      )

      expect(await deployer.cleanupOldBackups()).toBe(2)
    })
  })

  describe('executeCommand', () => {
    it('should execute command on remote server', async () => {
      await deployer.connect()
      mockExecCommand.mockResolvedValue({
        code: 0,
        stdout: 'command output',
        stderr: '',
      })

      const output = await deployer.executeCommand('wp cache flush')

      expect(output).toBe('command output')
      expect(mockExecCommand).toHaveBeenCalledWith('wp cache flush', {
        cwd: config.remotePath,
      })
    })

    it('should throw error when not connected', async () => {
      // Don't call connect - deployer is not connected
      await expect(deployer.executeCommand('ls')).rejects.toThrow('Not connected to SSH server')
    })

    it('should throw error when command fails', async () => {
      await deployer.connect()
      mockExecCommand.mockResolvedValue({
        code: 1,
        stdout: '',
        stderr: 'Command not found',
      })

      await expect(deployer.executeCommand('invalid-cmd')).rejects.toThrow('Command not found')
    })
  })

  describe('remote command quoting', () => {
    beforeEach(async () => {
      await deployer.connect()
      mockExecCommand.mockClear()
      mockExecCommand.mockResolvedValue({ code: 0, stdout: '', stderr: '' })
      vi.mocked(fs.writeFile).mockResolvedValue(undefined as never)
      vi.mocked(fs.remove).mockResolvedValue(undefined as never)
      mockPutFile.mockResolvedValue(undefined)
    })

    const lastCommand = () => mockExecCommand.mock.calls.at(-1)?.[0] as string

    it('passes a hostile path to rm as one literal argument after --', async () => {
      await deployer.deleteFile(HOSTILE)
      expect(shellArgs(lastCommand(), 2)).toEqual(['--', HOSTILE])
    })

    it('passes every hostile path in a batch delete literally', async () => {
      await deployer.deleteFiles([HOSTILE, '/var/www/plain.css'])
      expect(shellArgs(lastCommand(), 2)).toEqual(['--', HOSTILE, '/var/www/plain.css'])
    })

    it('passes a hostile directory to mkdir and test literally', async () => {
      await deployer.createDirectory(HOSTILE)
      expect(shellArgs(lastCommand(), 2)).toEqual(['--', HOSTILE])
      await deployer.pathExists(HOSTILE)
      expect(shellArgs(lastCommand(), 2)).toEqual([HOSTILE])
    })

    it('quotes the WordPress root in the cache flush', async () => {
      config.postDeploy = { wpRootPath: HOSTILE }
      deployer = new SSHDeployer(config)
      await deployer.connect()
      await deployer.flushWordPressCache()
      const command = lastCommand()
      expect(command.startsWith(`cd -- ${shellQuote(HOSTILE)} && `)).toBe(true)
      expect(shellArgs(command.split(' && ')[0], 1)).toEqual(['--', HOSTILE])
    })

    it('runs the OPcache reset from a mktemp file in the home directory, never /tmp', async () => {
      await deployer.postDeploy({ postDeploy: { clearCache: false }, keepBackups: 0 } as never)
      const command = mockExecCommand.mock.calls
        .map((call) => call[0] as string)
        .find((cmd) => cmd.includes('opcache_reset'))
      expect(command).toContain(`f=$(${REMOTE_MKTEMP})`)
      expect(command).toContain('rm -f -- "$f"')
      expect(command).not.toContain('/tmp/')
    })

    it('uploads template sync files to mktemp paths and removes them', async () => {
      mockExecCommand.mockImplementation(async (cmd: string) => {
        if (cmd === REMOTE_MKTEMP) {
          const n = mockExecCommand.mock.calls.filter((c) => c[0] === REMOTE_MKTEMP).length
          return { code: 0, stdout: `/home/deploy/.stratawp-tmp.${n}\n`, stderr: '' }
        }
        if (cmd.includes('wp post list')) {
          return { code: 0, stdout: 'ID,post_name\n12,home\n', stderr: '' }
        }
        return { code: 0, stdout: 'OK: Updated template ID 12', stderr: '' }
      })

      const result = await deployer.syncTemplate('<p>hi</p>', 'home', HOSTILE)

      expect(result.success).toBe(true)
      expect(mockPutFile.mock.calls.map((call) => call[1])).toEqual([
        '/home/deploy/.stratawp-tmp.1',
        '/home/deploy/.stratawp-tmp.2',
      ])
      const commands = mockExecCommand.mock.calls.map((call) => call[0] as string)
      expect(commands).toContain(
        `cd -- ${shellQuote(HOSTILE)} && wp eval-file '/home/deploy/.stratawp-tmp.2'`
      )
      expect(commands.at(-1)).toBe(
        "rm -f -- '/home/deploy/.stratawp-tmp.1' '/home/deploy/.stratawp-tmp.2'"
      )
      expect(commands.some((cmd) => cmd.includes('/tmp/'))).toBe(false)
    })

    it('refuses a template ID that is not a number', async () => {
      mockExecCommand.mockImplementation(async (cmd: string) => {
        if (cmd === REMOTE_MKTEMP) return { code: 0, stdout: '/home/deploy/.t\n', stderr: '' }
        return { code: 0, stdout: 'ID,post_name\n1);evil(,home\n', stderr: '' }
      })
      const result = await deployer.syncTemplate('<p>hi</p>', 'home', '/var/www')
      expect(result.success).toBe(false)
      expect(mockPutFile).toHaveBeenCalledTimes(1)
    })
  })

  describe('phpQuote', () => {
    it('escapes backslashes and single quotes', () => {
      expect(phpQuote("a\\b'c")).toBe("'a\\\\b\\'c'")
    })
  })

  describe('getType', () => {
    it('should return ssh', () => {
      expect(deployer.getType()).toBe('ssh')
    })
  })

  describe('getConnectionInfo', () => {
    it('should return connection details', () => {
      const info = deployer.getConnectionInfo()

      expect(info).toEqual({
        type: 'ssh',
        host: 'example.com',
        port: 22,
        remotePath: '/var/www/html/wp-content/themes/my-theme',
      })
    })
  })
})

describe('resolveBackupDir', () => {
  const theme = '/var/www/html/wp-content/themes/my-theme'

  it("defaults to ~/.stratawp-backups/<slug> in the remote user's home", () => {
    expect(resolveBackupDir(theme, undefined, '/home/deploy')).toBe(
      '/home/deploy/.stratawp-backups/my-theme'
    )
    expect(resolveBackupDir(`${theme}/`, '', '/home/deploy')).toBe(
      '/home/deploy/.stratawp-backups/my-theme'
    )
  })

  it('falls back to the old location next to the theme when the home is unknown', () => {
    expect(resolveBackupDir(theme, undefined, null)).toBe(legacyBackupDir(theme))
    expect(legacyBackupDir(`${theme}/`)).toBe(
      '/var/www/html/wp-content/themes/.stratawp-backups/my-theme'
    )
  })

  it('uses a configured path, expanding ~ and resolving relative paths against the home', () => {
    expect(resolveBackupDir(theme, '/srv/backups/site/', '/home/deploy')).toBe('/srv/backups/site')
    expect(resolveBackupDir(theme, '~/b/site', '/home/deploy')).toBe('/home/deploy/b/site')
    expect(resolveBackupDir(theme, '~', '/home/deploy')).toBe('/home/deploy')
    expect(resolveBackupDir(theme, 'b/site', '/home/deploy')).toBe('/home/deploy/b/site')
  })

  it('keeps a configured path relative to the login directory when the home is unknown', () => {
    expect(resolveBackupDir(theme, '~/b/site', null)).toBe('b/site')
    expect(resolveBackupDir(theme, '/srv/b', null)).toBe('/srv/b')
  })
})
