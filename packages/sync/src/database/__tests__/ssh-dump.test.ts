// packages/sync/src/database/__tests__/ssh-dump.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'fs/promises'

const ssh = vi.hoisted(() => ({
  commands: [] as string[],
  connected: false,
  exportResult: { code: 0, stdout: '', stderr: '' },
  mktempResult: { code: 0, stdout: '/home/site/.stratawp-db-export.Ab12Cd34', stderr: '' },
  getFileError: undefined as Error | undefined,
}))

vi.mock('node-ssh', () => ({
  NodeSSH: class {
    async connect() {
      ssh.connected = true
    }
    isConnected() {
      return ssh.connected
    }
    dispose() {
      ssh.connected = false
    }
    async execCommand(command: string) {
      ssh.commands.push(command)
      if (command.includes('mktemp')) return ssh.mktempResult
      if (command.includes(' db export ')) return ssh.exportResult
      return { code: 0, stdout: '', stderr: '' }
    }
    async getFile(local: string) {
      if (ssh.getFileError) throw ssh.getFileError
      const { writeFile } = await import('fs/promises')
      await writeFile(local, '-- dump\n')
    }
  },
}))

vi.mock('../../ssh/known-hosts.js', () => ({
  createHostVerifier: () => ({ hostVerifier: () => true, takeError: () => undefined }),
}))

const { SSHDatabaseDumper, REMOTE_MKTEMP, buildExportCommand, shellQuote, validateTableNames } =
  await import('../ssh-dump.js')

function dumper(wpPath = '/var/www/html') {
  return new SSHDatabaseDumper({
    ssh: { host: 'example.test', username: 'site', password: 'secret' },
    wpPath,
  })
}

describe('SSHDatabaseDumper remote commands', () => {
  beforeEach(() => {
    ssh.commands = []
    ssh.connected = false
    ssh.exportResult = { code: 0, stdout: '', stderr: '' }
    ssh.mktempResult = { code: 0, stdout: '/home/site/.stratawp-db-export.Ab12Cd34', stderr: '' }
    ssh.getFileError = undefined
  })

  it('exports to a private mktemp file in the home directory and removes it afterwards', async () => {
    const sql = await dumper().generateDumpSQL()

    expect(sql).toBe('-- dump\n')
    expect(ssh.commands).toEqual([
      REMOTE_MKTEMP,
      "cd -- '/var/www/html' && wp db export '/home/site/.stratawp-db-export.Ab12Cd34' --add-drop-table",
      "rm -f -- '/home/site/.stratawp-db-export.Ab12Cd34'",
    ])
    expect(REMOTE_MKTEMP).toContain('umask 077')
    expect(REMOTE_MKTEMP).toContain('mktemp "$HOME/')
    expect(REMOTE_MKTEMP).toContain('chmod 600')
    expect(ssh.commands.join('\n')).not.toContain('/tmp/')
    expect(ssh.connected).toBe(false)
  })

  it('removes the remote file when the export fails', async () => {
    ssh.exportResult = { code: 1, stdout: '', stderr: 'Error: access denied' }

    await expect(dumper().generateDumpSQL()).rejects.toThrow('access denied')
    expect(ssh.commands.at(-1)).toBe("rm -f -- '/home/site/.stratawp-db-export.Ab12Cd34'")
    expect(ssh.connected).toBe(false)
  })

  it('removes the remote file when the download fails', async () => {
    ssh.getFileError = new Error('sftp closed')

    await expect(dumper().generateDumpSQL()).rejects.toThrow('sftp closed')
    expect(ssh.commands.at(-1)).toBe("rm -f -- '/home/site/.stratawp-db-export.Ab12Cd34'")
  })

  it('stops without exporting when mktemp fails', async () => {
    ssh.mktempResult = { code: 1, stdout: '', stderr: 'mktemp: failed' }

    await expect(dumper().generateDumpSQL()).rejects.toThrow('private temp file')
    expect(ssh.commands).toEqual([REMOTE_MKTEMP])
  })

  it('quotes the tables list and the WordPress path', async () => {
    await dumper("/home/o'brien/www").generateDumpSQL({
      tables: ['wp_posts', ' wp_postmeta'],
      excludeTables: ['wp_users'],
    })

    expect(ssh.commands[1]).toBe(
      "cd -- '/home/o'\\''brien/www' && wp db export '/home/site/.stratawp-db-export.Ab12Cd34' --add-drop-table '--tables=wp_posts,wp_postmeta' '--exclude_tables=wp_users'"
    )
  })

  it('rejects table names that are not MySQL identifiers before connecting', async () => {
    await expect(dumper().generateDumpSQL({ tables: ['wp_posts;rm -rf ~'] })).rejects.toThrow(
      'Invalid table name in tables'
    )
    await expect(dumper().generateDumpSQL({ excludeTables: ['wp_users $(id)'] })).rejects.toThrow(
      'Invalid table name in excludeTables'
    )
    expect(ssh.commands).toEqual([])
  })

  it('leaves no local temp file behind', async () => {
    // Only the dumper's own stratawp-db-<timestamp>.sql: ssh-restore.test.ts runs in
    // parallel and briefly writes stratawp-db-push-<tag>.sql to the same folder.
    const ownTempFiles = async () =>
      (await fs.readdir((await import('os')).tmpdir())).filter((f) =>
        /^stratawp-db-\d+\.sql$/.test(f)
      )
    const before = await ownTempFiles()
    await dumper().generateDumpSQL()
    expect(await ownTempFiles()).toEqual(before)
  })
})

describe('ssh-dump helpers', () => {
  it('shellQuote makes one shell word', () => {
    expect(shellQuote('a b')).toBe("'a b'")
    expect(shellQuote("it's")).toBe("'it'\\''s'")
    expect(shellQuote('$(id)')).toBe("'$(id)'")
  })

  it('validateTableNames trims, drops empties and accepts WordPress names', () => {
    expect(validateTableNames([' wp_posts ', '', 'wp_2_options', 'my$table'])).toEqual([
      'wp_posts',
      'wp_2_options',
      'my$table',
    ])
    expect(validateTableNames(undefined)).toEqual([])
    expect(() => validateTableNames(['wp-posts'])).toThrow('Invalid table name')
    expect(() => validateTableNames(['a'.repeat(65)])).toThrow('Invalid table name')
  })

  it('buildExportCommand keeps a multi-word WP-CLI command as given', () => {
    expect(
      buildExportCommand({
        wpPath: '/srv/wp',
        wpCli: 'php ~/wp-cli.phar',
        remoteFile: '/home/u/.f',
      })
    ).toBe("cd -- '/srv/wp' && php ~/wp-cli.phar db export '/home/u/.f' --add-drop-table")
  })
})
