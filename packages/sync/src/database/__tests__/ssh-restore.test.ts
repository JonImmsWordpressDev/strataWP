// packages/sync/src/database/__tests__/ssh-restore.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ssh = vi.hoisted(() => ({
  commands: [] as { command: string; stdin?: string }[],
  uploaded: '',
  connected: false,
  tables: [] as string[],
  failOn: undefined as RegExp | undefined,
  dropFails: false,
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
    async putFile(local: string) {
      const { readFile } = await import('fs/promises')
      ssh.uploaded = await readFile(local, 'utf8')
    }
    async execCommand(command: string, options: { stdin?: string } = {}) {
      ssh.commands.push({ command, stdin: options.stdin })
      const text = `${command}\n${options.stdin ?? ''}`
      if (ssh.failOn?.test(text))
        return { code: 1, stdout: '', stderr: `ERROR: ${text.slice(-40)}` }
      if (command.includes('mktemp')) {
        return { code: 0, stdout: '/home/site/.stratawp-db-export.Ab12Cd34', stderr: '' }
      }
      if (options.stdin === 'SHOW TABLES') {
        return { code: 0, stdout: ssh.tables.join('\n') + '\n', stderr: '' }
      }
      if (ssh.dropFails && /^DROP TABLE IF EXISTS `stratawp_old_/.test(options.stdin ?? '')) {
        return { code: 1, stdout: '', stderr: 'ERROR 1142: DROP command denied' }
      }
      return { code: 0, stdout: '', stderr: '' }
    }
  },
}))

vi.mock('../../ssh/known-hosts.js', () => ({
  createHostVerifier: () => ({ hostVerifier: () => true, takeError: () => undefined }),
}))

const { SSHDatabaseRestorer, buildQueryCommand } = await import('../ssh-restore.js')

const dump = [
  'SET NAMES utf8mb4;',
  'DROP TABLE IF EXISTS `wp_options`;',
  'CREATE TABLE `wp_options` (`option_id` bigint NOT NULL);',
  "INSERT INTO `wp_options` VALUES (1,'home','http://local.test');",
  'DROP TABLE IF EXISTS `wp_new_table`;',
  'CREATE TABLE `wp_new_table` (`id` int);',
].join('\n')

function restorer() {
  return new SSHDatabaseRestorer({
    ssh: { host: 'example.test', username: 'site', password: 'secret' },
    wpPath: '/var/www/html',
  })
}

const stdinQueries = () => ssh.commands.map((c) => c.stdin).filter((s): s is string => !!s)

describe('SSHDatabaseRestorer', () => {
  beforeEach(() => {
    ssh.commands = []
    ssh.uploaded = ''
    ssh.connected = false
    ssh.tables = ['wp_options', 'wp_posts', 'stratawp_new_0_x']
    ssh.failOn = undefined
    ssh.dropFails = false
  })

  it('uploads the staged dump to a private file, loads it with wp db query, then swaps it in', async () => {
    const result = await restorer().restoreFromSQL(dump, {
      urlReplacements: [{ from: 'http://local.test', to: 'https://example.com' }],
    })

    // The uploaded SQL only names staging tables, and carries the URL replacement
    expect(ssh.uploaded).not.toContain('`wp_options`')
    expect(ssh.uploaded).toMatch(/^CREATE TABLE `stratawp_new_0_[0-9a-f]{6}`/m)
    expect(ssh.uploaded).toContain('https://example.com')
    expect(
      ssh.uploaded
        .trim()
        .split('\n')
        .every((line) => line.endsWith(';'))
    ).toBe(true)

    const commands = ssh.commands.map((c) => c.command)
    expect(commands[0]).toContain('mktemp')
    expect(commands[1]).toBe(
      "cd -- '/var/www/html' && wp db query --binary-mode < '/home/site/.stratawp-db-export.Ab12Cd34'"
    )
    expect(commands.at(-1)).toBe("rm -f -- '/home/site/.stratawp-db-export.Ab12Cd34'")

    const renames = stdinQueries().filter((q) => q.startsWith('RENAME TABLE'))
    expect(renames).toHaveLength(1)
    expect(renames[0]).toMatch(
      /`wp_options` TO `stratawp_old_0_[0-9a-f]{6}`, `stratawp_new_0_[0-9a-f]{6}` TO `wp_options`/
    )
    expect(renames[0]).toMatch(/`stratawp_new_1_[0-9a-f]{6}` TO `wp_new_table`$/)
    expect(stdinQueries().at(-1)).toMatch(/^DROP TABLE IF EXISTS `stratawp_old_0_/)

    expect(result).toEqual({ statements: 6, leftoverTables: [] })
    expect(ssh.connected).toBe(false)
  })

  it('drops the staging tables and never swaps when the load fails', async () => {
    ssh.failOn = /db query --binary-mode </

    await expect(restorer().restoreFromSQL(dump)).rejects.toThrow(/Failed to load the database/)

    const queries = stdinQueries()
    expect(queries.some((q) => q.startsWith('RENAME'))).toBe(false)
    expect(queries.filter((q) => q.startsWith('DROP TABLE IF EXISTS `stratawp_new_'))).toHaveLength(
      2
    )
    expect(queries.join('\n')).not.toMatch(/DROP TABLE IF EXISTS `wp_/)
    // The remote temp file is still removed
    expect(ssh.commands.at(-1)?.command).toMatch(/^rm -f -- /)
  })

  it('reports retired copies it could not drop without failing the restore', async () => {
    ssh.dropFails = true

    const result = await restorer().restoreFromSQL(dump)

    expect(result.leftoverTables).toEqual([expect.stringMatching(/^stratawp_old_0_/)])
  })

  it('refuses SQL it cannot stage before connecting', async () => {
    await expect(restorer().restoreFromSQL('DELETE FROM wp_users;')).rejects.toThrow(
      /Refusing before writing anything/
    )
    expect(ssh.commands).toEqual([])
  })

  it('refuses a versioned comment that hides a second statement before connecting', async () => {
    await expect(
      restorer().restoreFromSQL('/*!40101 SET NAMES utf8mb4; DROP TABLE wp_users */;')
    ).rejects.toThrow(/inside a versioned comment/)
    expect(ssh.commands).toEqual([])
  })
})

describe('buildQueryCommand', () => {
  it('quotes the path and file, and keeps client commands off', () => {
    expect(
      buildQueryCommand({ wpPath: "/srv/it's here", wpCli: 'php wp-cli.phar', file: '/home/f' })
    ).toBe("cd -- '/srv/it'\\''s here' && php wp-cli.phar db query --binary-mode < '/home/f'")
    expect(buildQueryCommand({ wpPath: '/w', wpCli: 'wp', skipColumnNames: true })).toBe(
      "cd -- '/w' && wp db query --binary-mode --skip-column-names"
    )
  })
})
