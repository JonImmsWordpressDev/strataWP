import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// deploy:test exits non-zero on any failed check, and deploy, deploy:test,
// rollback and sync:templates refuse an environment whose ${VAR} references are
// unresolved before they connect or build anything.

const m = vi.hoisted(() => ({
  envConfig: { current: {} as Record<string, unknown> },
  testConnection: vi.fn(),
  sshCtor: vi.fn(),
  execa: vi.fn(),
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
vi.mock('execa', () => ({ execa: m.execa }))
vi.mock('prompts', () => ({ default: vi.fn() }))
vi.mock('../utils/deploy-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/deploy-config')>()
  return {
    resolveDeployDefaults: actual.resolveDeployDefaults,
    unresolvedEnvRefusal: actual.unresolvedEnvRefusal,
    DeployConfigManager: class {
      loadEnvironment = async () => m.envConfig.current
      globalFallbackRefusal = async () => null
      load = async () => ({ defaults: {} })
    },
  }
})
vi.mock('../deployers/ssh', () => ({
  SSHDeployer: class {
    constructor() {
      m.sshCtor()
    }
    testConnection = m.testConnection
    connect = async () => {}
    disconnect = async () => {}
  },
}))
vi.mock('../deployers/ftp', () => ({
  FTPDeployer: class {
    constructor() {
      m.sshCtor()
    }
    testConnection = m.testConnection
  },
}))
vi.mock('@stratawp/sync', () => ({ SnapshotManager: class {} }))

import { deployCommand, testCommand } from '../commands/deploy/index'
import { listTemplatesCommand, syncTemplatesCommand } from '../commands/deploy/sync-templates'
import { rollbackCommand } from '../commands/rollback'

const ssh = (extra: Record<string, unknown> = {}) => ({
  type: 'ssh',
  host: 'example.test',
  port: 22,
  username: 'deploy',
  remotePath: '/var/www/wp-content/themes/my-theme',
  ...extra,
})

let logs: string[]

beforeEach(() => {
  vi.clearAllMocks()
  process.exitCode = undefined
  logs = []
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    logs.push(args.join(' '))
  })
  m.envConfig.current = ssh()
})

afterEach(() => {
  vi.restoreAllMocks()
  process.exitCode = undefined
})

describe('deploy:test exit code', () => {
  it('exits 0 when the connection succeeds', async () => {
    m.testConnection.mockResolvedValue(true)
    await testCommand('production')
    expect(process.exitCode).toBeUndefined()
  })

  it('exits 1 when the connection fails', async () => {
    m.testConnection.mockResolvedValue(false)
    await testCommand('production')
    expect(process.exitCode).toBe(1)
  })

  it('exits 1 when the connection test throws', async () => {
    m.testConnection.mockRejectedValue(new Error('ECONNREFUSED'))
    await testCommand('production')
    expect(process.exitCode).toBe(1)
  })

  it('exits 1 when the environment does not exist', async () => {
    m.envConfig.current = null as unknown as Record<string, unknown>
    await testCommand('production')
    expect(process.exitCode).toBe(1)
  })
})

describe('unresolved ${VAR} references', () => {
  beforeEach(() => {
    m.envConfig.current = ssh({
      password: '${STRATAWP_DEPLOY_PRODUCTION_PASSWORD}',
      passphrase: '${STRATAWP_DEPLOY_PRODUCTION_PASSPHRASE}',
    })
  })

  const named = () => {
    const out = logs.join('\n')
    expect(out).toContain('${STRATAWP_DEPLOY_PRODUCTION_PASSWORD}')
    expect(out).toContain('${STRATAWP_DEPLOY_PRODUCTION_PASSPHRASE}')
  }

  it('deploy:test refuses before connecting', async () => {
    await testCommand('production')
    expect(m.sshCtor).not.toHaveBeenCalled()
    expect(m.testConnection).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
    named()
  })

  it('deploy refuses before building or connecting', async () => {
    await deployCommand('production', { force: true })
    expect(m.execa).not.toHaveBeenCalled()
    expect(m.sshCtor).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
    named()
  })

  it('rollback refuses before connecting', async () => {
    await rollbackCommand(
      'production',
      undefined,
      { force: true },
      {
        loadEnvironment: async () => m.envConfig.current as never,
        interactive: false,
      }
    )
    expect(m.sshCtor).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
    named()
  })

  it('sync:templates and sync:templates:list refuse before connecting', async () => {
    await syncTemplatesCommand('production', { all: true })
    expect(m.sshCtor).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
    named()

    process.exitCode = undefined
    logs = []
    await listTemplatesCommand('production')
    expect(m.sshCtor).not.toHaveBeenCalled()
    expect(m.execa).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
    named()
  })

  it('sync:templates exits 1 when it cannot sync, and 0 on a dry run', async () => {
    const wpCli = process.execPath // any file that exists
    const list = (stdout: string) => m.execa.mockResolvedValueOnce({ stdout })
    const run = async (options = {}) => {
      process.exitCode = undefined
      await syncTemplatesCommand('production', { useGlobalConfig: true, wpCli, ...options })
      return process.exitCode
    }

    m.envConfig.current = null as never
    expect(await run()).toBe(1)
    m.envConfig.current = ssh({ type: 'sftp' })
    expect(await run()).toBe(1)
    m.envConfig.current = ssh({ password: 'x' })
    m.execa.mockRejectedValueOnce(new Error('no database'))
    expect(await run()).toBe(1)
    list('ID,post_name\n5,home')
    expect(await run({ template: 'missing' })).toBe(1)
    list('ID,post_name\n5,home')
    expect(await run({ dryRun: true })).toBeUndefined()
    expect(await run({ all: true, template: 'home' })).toBe(1)
    expect(logs.join('\n')).toContain('--all or --template')
  })
})
