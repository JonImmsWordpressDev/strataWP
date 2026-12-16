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
  sshRestorerConfigs: [] as unknown[],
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
  SSHDatabaseRestorer: class {
    constructor(config: unknown) {
      m.sshRestorerConfigs.push(config)
    }
    createBackup = m.createBackup
    restoreFromSQL = m.restoreFromSQL
  },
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

import {
  directPushTls,
  resolveSyncEnv,
  syncDbPullCommand,
  syncDbPushCommand,
} from '../commands/sync'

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
    m.sshRestorerConfigs.length = 0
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

  describe('push transport', () => {
    it('requires verified TLS for a direct push to a remote host', async () => {
      await syncDbPushCommand('staging', { force: true })

      expect(m.restorerConfigs).toEqual([
        expect.objectContaining({ host: 'db.example.com', ssl: { rejectUnauthorized: true } }),
      ])
      expect(output()).not.toMatch(/unencrypted/)
    })

    it('warns loudly on every push when a remote environment sets "ssl": false', async () => {
      useConfig({
        plain: {
          name: 'plain',
          url: 'https://plain.example.com',
          database: { ...db('plain_wp'), ssl: false },
        },
      })

      await syncDbPushCommand('plain', { force: true })

      expect(m.restorerConfigs).toEqual([expect.objectContaining({ ssl: false })])
      expect(output()).toMatch(/"ssl": false: .*unencrypted/)
      expect(m.calls).toEqual(['dump', 'backup', 'restore'])
    })

    it('pushes over SSH with WP-CLI when the environment has ssh, never connecting to MySQL', async () => {
      process.env.STRATAWP_SSH_PASSPHRASE = 'from-env'
      useConfig({
        remote: {
          name: 'remote',
          url: 'https://remote.example.com',
          ssh: { host: 'ssh.example.com', user: 'deploy', key: '~/.ssh/id_ed25519' },
          wpPath: '/var/www/html',
          database: db('remote_wp'),
        },
      })

      try {
        await syncDbPushCommand('remote', { force: true })
      } finally {
        delete process.env.STRATAWP_SSH_PASSPHRASE
      }

      expect(m.restorerConfigs).toEqual([])
      expect(m.sshRestorerConfigs).toEqual([
        {
          ssh: expect.objectContaining({
            host: 'ssh.example.com',
            username: 'deploy',
            privateKey: '~/.ssh/id_ed25519',
            passphrase: 'from-env',
          }),
          wpPath: '/var/www/html',
          wpCliPath: undefined,
        },
      ])
      expect(m.calls).toEqual(['dump', 'backup', 'restore'])
      expect(m.createBackup).toHaveBeenCalledWith('remote')
      expect(m.restoreFromSQL).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ atomic: true })
      )
      expect(process.exitCode).toBeUndefined()
    })

    it('refuses an SSH push without wpPath before touching anything', async () => {
      useConfig({
        remote: {
          name: 'remote',
          url: 'https://remote.example.com',
          ssh: { host: 'ssh.example.com', user: 'deploy' },
          database: db('remote_wp'),
        },
      })

      await syncDbPushCommand('remote', { force: true })

      expect(m.calls).toEqual([])
      expect(process.exitCode).toBe(1)
      expect(output()).toContain('wpPath')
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

describe('directPushTls', () => {
  const remote = { host: 'db.example.com', user: 'u', password: 'p', database: 'wp' }

  it('requires verified TLS for a remote host by default', () => {
    expect(directPushTls(remote)).toEqual({
      ssl: { rejectUnauthorized: true },
      plaintext: false,
    })
  })

  it('lets localhost, loopback addresses and sockets stay plaintext without a warning', () => {
    for (const host of ['localhost', '127.0.0.1', '::1', 'LocalHost ']) {
      expect(directPushTls({ ...remote, host })).toEqual({ ssl: false, plaintext: false })
    }
    expect(directPushTls({ ...remote, socketPath: '/tmp/mysql.sock' })).toEqual({
      ssl: false,
      plaintext: false,
    })
  })

  it('treats "ssl": false on a remote host as an explicit, reported opt-out', () => {
    expect(directPushTls({ ...remote, ssl: false })).toEqual({ ssl: false, plaintext: true })
  })

  it('keeps configured TLS options, verifying unless told not to', () => {
    expect(directPushTls({ ...remote, ssl: { ca: '/etc/ca.pem' } })).toEqual({
      ssl: { ca: '/etc/ca.pem', rejectUnauthorized: true },
      plaintext: false,
    })
    expect(
      directPushTls({ ...remote, host: 'localhost', ssl: { rejectUnauthorized: false } })
    ).toEqual({ ssl: { rejectUnauthorized: false }, plaintext: false })
  })
})
