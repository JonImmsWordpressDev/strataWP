import { beforeEach, describe, expect, it, vi } from 'vitest'

// Handlers must act on the option keys commander actually produces
// (see program-options.test.ts): dryRun, backup, wpPath, wpCli, urlReplace.

const m = vi.hoisted(() => ({
  envConfig: { current: {} as Record<string, unknown> },
  execa: vi.fn(),
  sshCtor: vi.fn(),
  sshDeploy: vi.fn(),
  createSnapshot: vi.fn(),
  prompts: vi.fn(),
  restorerCtor: vi.fn(),
  restoreFromSQL: vi.fn(),
  readFile: vi.fn(),
}))

vi.mock('ora', () => ({
  default: () => {
    const spinner: Record<string, unknown> = { text: '' }
    for (const key of ['start', 'succeed', 'fail', 'warn', 'stop']) spinner[key] = () => spinner
    return spinner
  },
}))
vi.mock('execa', () => ({ execa: m.execa }))
vi.mock('fs-extra', () => ({ default: { pathExists: async () => true } }))
vi.mock('fs/promises', () => ({ readFile: m.readFile }))
vi.mock('prompts', () => ({ default: m.prompts }))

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
vi.mock('../utils/manifest', () => ({
  ManifestManager: class {
    static keyFor = () => 'production--test'
    loadCurrent = async () => null
    create = async () => ({ metadata: {} })
    save = async () => {}
  },
}))
vi.mock('../utils/file-filter', () => ({
  FileFilter: class {
    loadDeployIgnore = async () => {}
    scanDirectory = async () => [{ relativePath: 'style.css', size: 1 }]
    static formatSize = () => '1 B'
    static calculateTotalSize = () => 1
    static compareFileLists = () => ({ added: [], modified: [], deleted: [], unchanged: [] })
  },
}))
vi.mock('../deployers/ssh', () => ({
  SSHDeployer: class {
    constructor() {
      m.sshCtor()
    }
    connect = async () => {}
    disconnect = async () => {}
    setProgressCallback = () => {}
    deploy = m.sshDeploy
    getWpRootPath = () => '/remote'
    listRemoteTemplates = async () => []
  },
}))
vi.mock('../deployers/ftp', () => ({ FTPDeployer: class {} }))
vi.mock('@stratawp/sync', () => ({
  SnapshotManager: class {
    createSnapshot = m.createSnapshot
  },
  DatabaseDumper: class {
    generateDumpSQL = async () => "INSERT INTO wp_options VALUES ('http://remote.test');"
  },
  SSHDatabaseDumper: class {},
  DatabaseRestorer: class {
    constructor() {
      m.restorerCtor()
    }
    createBackup = async () => '/backup.sql'
    restoreFromSQL = m.restoreFromSQL
  },
  UrlReplacer: { detectUrls: () => ['http://remote.test'] },
}))

import { deployCommand } from '../commands/deploy/index'
import { listTemplatesCommand, syncTemplatesCommand } from '../commands/deploy/sync-templates'
import { syncDbPullCommand, syncDbPushCommand } from '../commands/sync'

const db = { host: 'localhost', user: 'root', password: '', database: 'wp' }
const syncConfig = {
  environments: {
    local: { name: 'local', url: 'http://local.test', database: db },
    production: { name: 'production', url: 'http://remote.test', database: db },
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.envConfig.current = {
    type: 'ssh',
    host: 'example.test',
    remotePath: '/r',
    localWpCli: '/config/wp',
  }
  m.execa.mockResolvedValue({ stdout: 'ID,post_name\n1,home' })
  m.createSnapshot.mockResolvedValue({ id: 'snap-1' })
  m.sshDeploy.mockResolvedValue({ success: false, errorMessage: 'stubbed' })
  m.prompts.mockResolvedValue({ confirm: true, confirmed: true })
  m.readFile.mockResolvedValue(JSON.stringify(syncConfig))
})

describe('deploy', () => {
  it('--dry-run deploys nothing and takes no snapshot', async () => {
    await deployCommand('production', { dryRun: true, build: false, backup: true, force: true })
    expect(m.sshCtor).not.toHaveBeenCalled()
    expect(m.createSnapshot).not.toHaveBeenCalled()
  })

  it('--no-backup skips the snapshot and the remote backup', async () => {
    await deployCommand('production', { build: false, backup: false, force: true })
    expect(m.createSnapshot).not.toHaveBeenCalled()
    expect(m.sshDeploy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ createBackup: false })
    )
  })

  it('takes a snapshot and a remote backup by default', async () => {
    await deployCommand('production', { build: false, backup: true, force: true })
    expect(m.createSnapshot).toHaveBeenCalledTimes(1)
    expect(m.sshDeploy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ createBackup: true })
    )
  })
})

describe('sync:templates', () => {
  it('--dry-run never connects to the remote', async () => {
    await syncTemplatesCommand('production', { dryRun: true })
    expect(m.sshCtor).not.toHaveBeenCalled()
  })

  it('--wp-path and --wp-cli reach WP-CLI, and --wp-cli wins over config', async () => {
    await syncTemplatesCommand('production', { dryRun: true, wpPath: '/site', wpCli: '/flag/wp' })
    expect(m.execa).toHaveBeenCalledWith('/flag/wp', expect.arrayContaining(['--path=/site']))
  })

  it('falls back to localWpCli from config', async () => {
    await syncTemplatesCommand('production', { dryRun: true, wpPath: '/site' })
    expect(m.execa).toHaveBeenCalledWith('/config/wp', expect.arrayContaining(['--path=/site']))
  })

  it('sync:templates:list passes --wp-path and --wp-cli through', async () => {
    m.envConfig.current = { type: 'sftp', localWpCli: '/config/wp' }
    await listTemplatesCommand('production', { wpPath: '/site', wpCli: '/flag/wp' })
    expect(m.execa).toHaveBeenCalledWith('/flag/wp', expect.arrayContaining(['--path=/site']))
  })
})

describe('sync:db', () => {
  it('pull --dry-run neither prompts nor restores', async () => {
    await syncDbPullCommand('production', { dryRun: true })
    expect(m.prompts).not.toHaveBeenCalled()
    expect(m.restorerCtor).not.toHaveBeenCalled()
  })

  it('pull --no-url-replace restores without URL replacements', async () => {
    await syncDbPullCommand('production', { urlReplace: false })
    expect(m.restoreFromSQL).toHaveBeenCalledWith(expect.any(String), {
      urlReplacements: [],
      atomic: true,
    })
  })

  it('pull replaces URLs by default', async () => {
    await syncDbPullCommand('production', {})
    expect(m.restoreFromSQL).toHaveBeenCalledWith(expect.any(String), {
      urlReplacements: [{ from: 'http://remote.test', to: 'http://local.test' }],
      atomic: true,
    })
  })

  it('push --no-url-replace restores without URL replacements', async () => {
    await syncDbPushCommand('production', { urlReplace: false, force: true })
    expect(m.restoreFromSQL).toHaveBeenCalledWith(expect.any(String), {
      urlReplacements: [],
      atomic: true,
    })
  })

  it('push --dry-run to production does not ask for confirmation', async () => {
    await syncDbPushCommand('production', { dryRun: true })
    expect(m.prompts).not.toHaveBeenCalled()
    expect(m.restorerCtor).not.toHaveBeenCalled()
  })
})
