import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// sync:db:push overwrites a remote database. These tests pin the safety rails:
// a remote backup before anything is written, an atomic restore, confirmation,
// and a non-zero exit code whenever the push does not happen.

const m = vi.hoisted(() => ({
  calls: [] as string[],
  prompts: vi.fn(),
  readFile: vi.fn(),
  createBackup: vi.fn(),
  restoreFromSQL: vi.fn(),
  generateDumpSQL: vi.fn(),
  restorerConfigs: [] as unknown[],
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
vi.mock('fs/promises', () => ({ readFile: m.readFile }))
vi.mock('@stratawp/sync', () => ({
  DatabaseDumper: class {
    generateDumpSQL = m.generateDumpSQL
  },
  SSHDatabaseDumper: class {},
  UrlReplacer: class {
    static detectUrls = () => []
  },
  DatabaseRestorer: class {
    constructor(config: unknown) {
      m.restorerConfigs.push(config)
    }
    createBackup = m.createBackup
    restoreFromSQL = m.restoreFromSQL
  },
}))

import { resolveSyncEnv, syncDbPullCommand, syncDbPushCommand } from '../commands/sync'

const db = (database: string) => ({ host: 'db.example.com', user: 'u', password: 'p', database })

function useConfig(extra: Record<string, unknown> = {}) {
  m.readFile.mockResolvedValue(
    JSON.stringify({
      environments: {
        local: { name: 'local', url: 'http://local.test', database: db('local_wp') },
        staging: {
          name: 'staging',
          url: 'https://staging.example.com',
          database: db('staging_wp'),
        },
        live: {
          name: 'live',
          url: 'https://example.com',
          database: db('live_wp'),
          protected: true,
        },
        ...extra,
      },
    })
  )
}

const output = () =>
  [...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls].flat().join('\n')

describe('sync:db safety', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.calls.length = 0
    m.restorerConfigs.length = 0
    process.exitCode = undefined
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    useConfig()
    m.prompts.mockResolvedValue({ confirmed: true })
    m.generateDumpSQL.mockImplementation(async () => {
      m.calls.push('dump')
      return 'INSERT INTO `wp_options` VALUES (1);'
    })
    m.createBackup.mockImplementation(async () => {
      m.calls.push('backup')
      return '.stratawp-snapshots/backup-staging.sql.gz'
    })
    m.restoreFromSQL.mockImplementation(async () => {
      m.calls.push('restore')
      return { leftoverTables: [] }
    })
  })

  afterEach(() => {
    process.exitCode = undefined
    vi.restoreAllMocks()
  })

  describe('push', () => {
    it('backs up the remote database before writing to it, and restores atomically', async () => {
      await syncDbPushCommand('staging', { force: true })

      expect(m.calls).toEqual(['dump', 'backup', 'restore'])
      expect(m.createBackup).toHaveBeenCalledWith('staging')
      expect(m.restoreFromSQL).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ atomic: true })
      )
      expect(output()).toContain('.stratawp-snapshots/backup-staging.sql.gz')
      expect(process.exitCode).toBeUndefined()
    })

    it('writes nothing and exits non-zero when the backup fails', async () => {
      m.createBackup.mockRejectedValue(new Error('SELECT command denied'))

      await syncDbPushCommand('staging', { force: true })

      expect(m.restoreFromSQL).not.toHaveBeenCalled()
      expect(process.exitCode).toBe(1)
      expect(output()).toMatch(/backup/i)
      expect(output()).toMatch(/no changes/i)
    })

    it('exits non-zero and says the remote was left unchanged when the restore fails', async () => {
      m.restoreFromSQL.mockRejectedValue(new Error('Lost connection to MySQL server'))

      await syncDbPushCommand('staging', { force: true })

      expect(process.exitCode).toBe(1)
      expect(output()).toContain('Lost connection to MySQL server')
      expect(output()).toMatch(/unchanged/i)
    })

    it('asks before every push, not only to an environment named production', async () => {
      await syncDbPushCommand('staging', {})

      expect(m.prompts).toHaveBeenCalledTimes(1)
      expect(m.calls).toEqual(['dump', 'backup', 'restore'])
    })

    it('does nothing and exits non-zero when the push is not confirmed', async () => {
      m.prompts.mockResolvedValue({ confirmed: false })

      await syncDbPushCommand('staging', {})

      expect(m.calls).toEqual([])
      expect(process.exitCode).toBe(1)
    })

    it('makes a protected environment type its name, even with --force', async () => {
      m.prompts.mockResolvedValue({ typed: 'liv' })
      await syncDbPushCommand('live', { force: true })
      expect(m.prompts).toHaveBeenCalledWith(expect.objectContaining({ type: 'text' }))
      expect(m.calls).toEqual([])
      expect(process.exitCode).toBe(1)

      process.exitCode = undefined
      m.prompts.mockResolvedValue({ typed: 'live' })
      await syncDbPushCommand('live', { force: true })
      expect(m.calls).toEqual(['dump', 'backup', 'restore'])
      expect(process.exitCode).toBeUndefined()
    })

    it('warns about retired tables it could not drop without failing the push', async () => {
      m.restoreFromSQL.mockResolvedValue({ leftoverTables: ['stratawp_old_0_abc123'] })

      await syncDbPushCommand('staging', { force: true })

      expect(output()).toContain('stratawp_old_0_abc123')
      expect(process.exitCode).toBeUndefined()
    })

    it('exits non-zero when the environment is missing', async () => {
      await syncDbPushCommand('nowhere', { force: true })

      expect(m.calls).toEqual([])
      expect(process.exitCode).toBe(1)
    })

    it('--dry-run neither backs up nor writes', async () => {
      await syncDbPushCommand('live', { dryRun: true })

      expect(m.calls).toEqual(['dump'])
      expect(process.exitCode).toBeUndefined()
    })
  })

  describe('pull', () => {
    it('restores the local database atomically', async () => {
      await syncDbPullCommand('staging', {})

      expect(m.restoreFromSQL).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ atomic: true })
      )
    })

    it('exits non-zero when the pull fails', async () => {
      m.restoreFromSQL.mockRejectedValue(new Error('Access denied'))

      await syncDbPullCommand('staging', {})

      expect(process.exitCode).toBe(1)
    })
  })

  describe('${VAR} references', () => {
    afterEach(() => {
      delete process.env.STRATAWP_TEST_STAGING_PASS
    })

    it('resolves a ${VAR} password before connecting', async () => {
      process.env.STRATAWP_TEST_STAGING_PASS = 's3cret'
      useConfig({
        staging: {
          name: 'staging',
          url: 'https://staging.example.com',
          database: { ...db('staging_wp'), password: '${STRATAWP_TEST_STAGING_PASS}' },
        },
      })

      await syncDbPushCommand('staging', { force: true })

      expect(m.restorerConfigs).toEqual([expect.objectContaining({ password: 's3cret' })])
      expect(process.exitCode).toBeUndefined()
    })

    it('touches no database and exits non-zero when a referenced variable is unset', async () => {
      useConfig({
        staging: {
          name: 'staging',
          url: 'https://staging.example.com',
          database: { ...db('staging_wp'), password: '${STRATAWP_TEST_STAGING_PASS}' },
        },
      })

      await syncDbPushCommand('staging', { force: true })

      expect(m.calls).toEqual([])
      expect(process.exitCode).toBe(1)
      expect(output()).toContain('STRATAWP_TEST_STAGING_PASS')
    })
  })
})

describe('resolveSyncEnv', () => {
  it('replaces whole-value ${VAR} strings at any depth and lists unset ones', () => {
    const { config, missing } = resolveSyncEnv(
      {
        environments: {
          production: {
            url: 'https://example.com/${NOT_A_REFERENCE}',
            database: { host: '${DB_HOST}', password: '${DB_PASS}', port: 3306 },
            ssh: { passphrase: '${SSH_PASS}' },
          },
        },
      },
      { DB_HOST: 'db.internal', DB_PASS: 'pw' }
    )
    expect(config.environments.production).toEqual({
      url: 'https://example.com/${NOT_A_REFERENCE}',
      database: { host: 'db.internal', password: 'pw', port: 3306 },
      ssh: { passphrase: '${SSH_PASS}' },
    })
    expect(missing).toEqual(['SSH_PASS'])
  })
})
