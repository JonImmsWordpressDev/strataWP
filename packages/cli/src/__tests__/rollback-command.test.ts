import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EnvironmentConfig } from '../utils/deploy-config'

// stratawp rollback replaces a live theme directory over SSH. These tests run
// the real SSHDeployer against a mocked SSH connection and pin the rails:
// SSH only, a backup that exists, confirmation, protected environments.

const m = vi.hoisted(() => ({
  prompts: vi.fn(),
  connect: vi.fn(),
  dispose: vi.fn(),
  execCommand: vi.fn(),
}))

vi.mock('ora', () => ({
  default: () => {
    const spinner: Record<string, unknown> = { text: '' }
    for (const key of ['start', 'succeed', 'fail', 'warn', 'stop', 'info']) {
      spinner[key] = () => spinner
    }
    return spinner
  },
}))
vi.mock('prompts', () => ({ default: m.prompts }))
vi.mock('execa', () => ({ execa: vi.fn().mockRejectedValue(new Error('no rsync')) }))
vi.mock('node-ssh', () => ({
  NodeSSH: class {
    connect = m.connect
    dispose = m.dispose
    isConnected = () => true
    execCommand = m.execCommand
  },
}))

import { findBackup, rollbackCommand } from '../commands/rollback'

const dir = '/srv/wp-content/themes/.stratawp-backups/my-theme'
const listing = `1704153600 ${dir}/backup-2024-01-02\n1704067200 ${dir}/backup-2024-01-01\n`

function env(extra: Partial<EnvironmentConfig> = {}): EnvironmentConfig {
  return {
    type: 'ssh',
    host: 'example.com',
    port: 22,
    username: 'deploy',
    password: 'secret',
    remotePath: '/srv/wp-content/themes/my-theme',
    buildBefore: false,
    ...extra,
  }
}

/** Answer the SSH commands rollback runs: the backup listing and the restore script. */
function remote(backups = listing) {
  m.execCommand.mockImplementation(async (command: string) => {
    if (command.startsWith('find ')) return { code: 0, stdout: backups, stderr: '' }
    if (command.startsWith('sh -c ')) {
      return {
        code: 0,
        stdout: `kept=${dir}/backup-2026-12-15T05-00-00-before-rollback\n`,
        stderr: '',
      }
    }
    return { code: 0, stdout: '', stderr: '' }
  })
}

const restoreCommands = () =>
  m.execCommand.mock.calls.map((c) => c[0] as string).filter((c) => c.startsWith('sh -c '))

const output = () => vi.mocked(console.log).mock.calls.flat().join('\n')

async function run(
  config: EnvironmentConfig | null,
  snapshot?: string,
  options: { force?: boolean } = {},
  interactive = true
) {
  await rollbackCommand('production', snapshot, options, {
    loadEnvironment: async () => config,
    interactive,
  })
}

describe('stratawp rollback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.exitCode = undefined
    vi.spyOn(console, 'log').mockImplementation(() => {})
    m.connect.mockResolvedValue(undefined)
    m.prompts.mockResolvedValue({ confirmed: true })
    remote()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    process.exitCode = undefined
  })

  it('lists the backups and asks which one when no snapshot is given', async () => {
    m.prompts
      .mockResolvedValueOnce({ picked: 'backup-2024-01-01' })
      .mockResolvedValueOnce({ confirmed: true })

    await run(env())

    const select = m.prompts.mock.calls[0][0]
    expect(select.type).toBe('select')
    expect(select.choices.map((c: { value: string }) => c.value)).toEqual([
      'backup-2024-01-02',
      'backup-2024-01-01',
    ])
    expect(restoreCommands()).toHaveLength(1)
    expect(restoreCommands()[0]).toContain(`${dir}/backup-2024-01-01`)
    expect(output()).toContain('backup-2026-12-15T05-00-00-before-rollback')
    expect(process.exitCode).toBeUndefined()
    expect(m.dispose).toHaveBeenCalled()
  })

  it('says once when backups are still in the old location inside the web root', async () => {
    const home = '/home/deploy/.stratawp-backups/my-theme'
    m.execCommand.mockImplementation(async (command: string) => {
      if (command === 'printf %s "$HOME"') return { code: 0, stdout: '/home/deploy', stderr: '' }
      if (command.startsWith(`find '${home}'`)) {
        return { code: 0, stdout: `1704240000 ${home}/backup-2024-01-03\n`, stderr: '' }
      }
      if (command.startsWith('find ')) return { code: 0, stdout: listing, stderr: '' }
      return { code: 0, stdout: 'kept=\n', stderr: '' }
    })

    await run(env(), '3', { force: true })

    const note = output()
    expect(note.split('old location').length - 1).toBe(1)
    expect(note).toContain(`2 backup(s) are in the old location ${dir}`)
    expect(note).toContain(`New backups go to ${home}`)
    expect(restoreCommands()[0]).toContain(`${dir}/backup-2024-01-01`)
  })

  it('prints no old-location note when every backup is in the new location', async () => {
    m.execCommand.mockImplementation(async (command: string) => {
      if (command === 'printf %s "$HOME"') return { code: 0, stdout: '/home/deploy', stderr: '' }
      if (command.startsWith("find '/home/deploy/")) {
        return {
          code: 0,
          stdout: '1704240000 /home/deploy/.stratawp-backups/my-theme/backup-2024-01-03\n',
          stderr: '',
        }
      }
      return { code: 0, stdout: 'kept=\n', stderr: '' }
    })

    await run(env(), '1', { force: true })

    expect(output()).not.toContain('old location')
  })

  it('restores a backup given by its position, after confirming', async () => {
    await run(env(), '1')

    expect(m.prompts).toHaveBeenCalledTimes(1)
    expect(m.prompts.mock.calls[0][0].type).toBe('confirm')
    expect(restoreCommands()[0]).toContain(`${dir}/backup-2024-01-02`)
  })

  it('changes nothing when the confirmation is declined', async () => {
    m.prompts.mockResolvedValue({ confirmed: false })

    await run(env(), 'backup-2024-01-01')

    expect(restoreCommands()).toHaveLength(0)
    expect(process.exitCode).toBe(1)
  })

  it('--force skips the confirmation', async () => {
    await run(env(), 'backup-2024-01-01', { force: true })

    expect(m.prompts).not.toHaveBeenCalled()
    expect(restoreCommands()).toHaveLength(1)
  })

  it('a protected environment must type its name, even with --force', async () => {
    m.prompts.mockResolvedValue({ typed: 'staging' })
    await run(env({ protected: true }), '1', { force: true })
    expect(m.prompts.mock.calls[0][0].type).toBe('text')
    expect(restoreCommands()).toHaveLength(0)
    expect(process.exitCode).toBe(1)

    process.exitCode = undefined
    m.prompts.mockResolvedValue({ typed: 'production' })
    await run(env({ protected: true }), '1', { force: true })
    expect(restoreCommands()).toHaveLength(1)
    expect(process.exitCode).toBeUndefined()
  })

  it('without a terminal it needs a snapshot and --force, and never rolls back a protected environment', async () => {
    await run(env(), undefined, { force: true }, false)
    expect(output()).toContain('backup-2024-01-02')
    expect(restoreCommands()).toHaveLength(0)
    expect(process.exitCode).toBe(1)

    process.exitCode = undefined
    await run(env(), '1', {}, false)
    expect(restoreCommands()).toHaveLength(0)
    expect(process.exitCode).toBe(1)

    process.exitCode = undefined
    await run(env({ protected: true }), '1', { force: true }, false)
    expect(restoreCommands()).toHaveLength(0)
    expect(process.exitCode).toBe(1)

    process.exitCode = undefined
    await run(env(), '1', { force: true }, false)
    expect(restoreCommands()).toHaveLength(1)
    expect(m.prompts).not.toHaveBeenCalled()
  })

  it('rejects a snapshot that is not one of the listed backups', async () => {
    await run(env(), '../../uploads', { force: true })

    expect(restoreCommands()).toHaveLength(0)
    expect(output()).toContain('No backup "../../uploads"')
    expect(process.exitCode).toBe(1)
  })

  it('says so when the environment has no backups', async () => {
    remote('')

    await run(env(), undefined, { force: true })

    expect(output()).toContain('No backups')
    expect(restoreCommands()).toHaveLength(0)
    expect(process.exitCode).toBe(1)
  })

  it('reports a failed restore and exits 1', async () => {
    m.execCommand.mockImplementation(async (command: string) => {
      if (command.startsWith('find ')) return { code: 0, stdout: listing, stderr: '' }
      return { code: 4, stdout: '', stderr: 'Could not copy the backup; the theme was not changed' }
    })

    await run(env(), '1', { force: true })

    expect(output()).toContain('the theme was not changed')
    expect(process.exitCode).toBe(1)
    expect(m.dispose).toHaveBeenCalled()
  })

  it.each(['ftp', 'sftp'] as const)(
    'refuses a %s environment and explains rollback needs SSH',
    async (type) => {
      await run(env({ type }), '1', { force: true })

      expect(m.connect).not.toHaveBeenCalled()
      expect(output()).toContain('Rollback needs an SSH environment')
      expect(process.exitCode).toBe(1)
    }
  )

  it('reports an unknown environment', async () => {
    await run(null, '1')

    expect(m.connect).not.toHaveBeenCalled()
    expect(output()).toContain('not found')
    expect(process.exitCode).toBe(1)
  })

  it("refuses another theme's global environment before connecting, unless --use-global-config", async () => {
    const refusal = vi.fn(async () => 'remotePath is not this theme; pass --use-global-config')
    const go = (options: { force?: boolean; useGlobalConfig?: boolean }) =>
      rollbackCommand('production', '1', options, {
        loadEnvironment: async () => env(),
        globalFallbackRefusal: refusal,
        interactive: false,
      })

    await go({ force: true })
    expect(process.exitCode).toBe(1)
    expect(m.connect).not.toHaveBeenCalled()
    expect(output()).toContain('--use-global-config')

    process.exitCode = undefined
    refusal.mockClear()
    await go({ force: true, useGlobalConfig: true })
    expect(refusal).not.toHaveBeenCalled()
    expect(restoreCommands()).toHaveLength(1)
    expect(process.exitCode).toBeUndefined()
  })
})

describe('findBackup', () => {
  const backups = [
    { id: 'backup-b', path: `${dir}/backup-b`, created: 2 },
    { id: 'backup-a', path: `${dir}/backup-a`, created: 1 },
  ]

  it('finds by id or 1-based position, and nothing else', () => {
    expect(findBackup(backups, 'backup-a')?.id).toBe('backup-a')
    expect(findBackup(backups, '1')?.id).toBe('backup-b')
    expect(findBackup(backups, '3')).toBeUndefined()
    expect(findBackup(backups, '0')).toBeUndefined()
    expect(findBackup(backups, '1x')).toBeUndefined()
    expect(findBackup(backups, `${dir}/backup-a`)).toBeUndefined()
  })
})
