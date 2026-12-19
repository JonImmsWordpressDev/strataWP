import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'

// The deploy hook that clears the database copies bake queued. The deployer and clearBaked are
// stubbed: nothing here opens an SSH session or runs `wp eval`.

const m = vi.hoisted(() => ({
  envConfig: { current: {} as Record<string, unknown> },
  deploy: vi.fn(),
  prompts: vi.fn(),
  connect: vi.fn(),
  flush: vi.fn(),
  disconnect: vi.fn(),
}))

vi.mock('ora', () => ({
  default: () => {
    const spinner: Record<string, unknown> = { text: '' }
    for (const key of ['start', 'succeed', 'fail', 'warn', 'stop']) spinner[key] = () => spinner
    return spinner
  },
}))
vi.mock('execa', () => ({ execa: vi.fn() }))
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
    setProgressCallback = () => {}
    deploy = m.deploy
    connect = m.connect
    flushWordPressCache = m.flush
    disconnect = m.disconnect
  },
}))
vi.mock('../deployers/ftp', () => ({
  FTPDeployer: class {
    setProgressCallback = () => {}
    deploy = m.deploy
  },
}))
vi.mock('@stratawp/sync', () => ({ SnapshotManager: class {} }))

import { deployCommand } from '../commands/deploy/index'
import { ClearManifestError } from '../commands/bake'

const manifest = (pendingClear: Array<{ key: string; dbHash: string }>) => ({
  version: 1,
  environments: {
    production: { items: {}, menus: {}, pendingClear, openFlags: [] },
  },
})
const QUEUED = [
  { key: 'template:single', dbHash: 'a'.repeat(64) },
  { key: 'styles', dbHash: 'b'.repeat(64) },
]

let tmp: string
let logged: string[]
const out = () => logged.join('\n')
const clearBaked = vi.fn()
const base = { build: false, backup: false }

beforeEach(async () => {
  vi.clearAllMocks()
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'deploy-clear-'))
  vi.spyOn(process, 'cwd').mockReturnValue(tmp)
  await fs.writeJSON(path.join(tmp, '.stratawp-bake.json'), manifest(QUEUED))
  logged = []
  vi.spyOn(console, 'log').mockImplementation((...a) => void logged.push(a.join(' ')))
  vi.spyOn(console, 'error').mockImplementation((...a) => void logged.push(a.join(' ')))
  m.envConfig.current = { type: 'ssh', host: 'example.test', remotePath: '/r' }
  m.deploy.mockResolvedValue({
    success: true,
    filesUploaded: 1,
    duration: 1000,
    validation: { success: true, checks: [] },
  })
  m.prompts.mockResolvedValue({ confirm: true })
  clearBaked.mockResolvedValue({ cleared: 2, skipped: 0, failed: 0, waiting: 0 })
  m.connect.mockResolvedValue(undefined)
  m.flush.mockResolvedValue(true)
  m.disconnect.mockResolvedValue(undefined)
})

afterEach(async () => {
  vi.restoreAllMocks()
  process.exitCode = undefined
  await fs.remove(tmp)
})

describe('deploy and the baked database copies', () => {
  it('--clear-baked clears after a successful deploy, without asking', async () => {
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(clearBaked).toHaveBeenCalledTimes(1)
    expect(clearBaked).toHaveBeenCalledWith(
      expect.objectContaining({ environment: 'production', themeDir: tmp, confirm: 'yes' })
    )
    expect(clearBaked.mock.calls[0][0].dryRun).toBeFalsy()
  })

  it('--force without --clear-baked and without a TTY never clears and prints the note', async () => {
    clearBaked.mockResolvedValue({ cleared: 0, skipped: 0, failed: 0, waiting: 2 })
    await deployCommand('production', { ...base, force: true }, { clearBaked, interactive: false })
    expect(clearBaked).toHaveBeenCalledWith(expect.objectContaining({ confirm: 'never' }))
    expect(out()).toContain(
      '2 database copies are waiting to be cleared; run stratawp bake:clear production or deploy with --clear-baked.'
    )
    expect(process.exitCode).toBeUndefined()
  })

  it('--force without --clear-baked asks with a TTY', async () => {
    await deployCommand('production', { ...base, force: true }, { clearBaked, interactive: true })
    expect(clearBaked).toHaveBeenCalledWith(expect.objectContaining({ confirm: 'ask' }))
  })

  it('a failed upload never clears', async () => {
    m.deploy.mockResolvedValue({ success: false, errorMessage: 'upload failed', duration: 1 })
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(clearBaked).not.toHaveBeenCalled()
  })

  it('failed validation never clears', async () => {
    m.deploy.mockResolvedValue({
      success: true,
      filesUploaded: 1,
      duration: 1000,
      validation: { success: false, checks: [{ name: 'HTTP', passed: false }] },
    })
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(clearBaked).not.toHaveBeenCalled()
    expect(out()).toMatch(/Not clearing the baked database copies: validation failed/)
  })

  it('--dry-run lists the queued copies without asking or clearing', async () => {
    await deployCommand('production', { ...base, dryRun: true }, { clearBaked, interactive: true })
    expect(m.deploy).not.toHaveBeenCalled()
    expect(clearBaked).toHaveBeenCalledWith(expect.objectContaining({ dryRun: true }))
  })

  it('does not call clearBaked when nothing is queued for this environment', async () => {
    await fs.writeJSON(path.join(tmp, '.stratawp-bake.json'), manifest([]))
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(clearBaked).not.toHaveBeenCalled()
    await fs.remove(path.join(tmp, '.stratawp-bake.json'))
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(clearBaked).not.toHaveBeenCalled()
  })

  it('a clear that fails is reported, but the deploy still succeeds', async () => {
    clearBaked.mockRejectedValue(new Error('Could not clear environment "production": boom'))
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(out()).toContain('Could not clear environment "production": boom')
    expect(out()).toMatch(/The deploy itself succeeded/)
    expect(out()).toContain('Deployment successful!')
    expect(process.exitCode).toBeUndefined()
  })

  it('a clear that ran but could not update the manifest says so, and the deploy still succeeds', async () => {
    clearBaked.mockRejectedValue(
      new ClearManifestError('production', ['template:single', 'styles'], 'EACCES')
    )
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(out()).toContain(
      'Remove these keys from environments.production.pendingClear by hand, then commit it: template:single, styles'
    )
    expect(out()).toContain(
      'The deploy itself succeeded and the clear ran; only the manifest is out of date.'
    )
    expect(out()).not.toMatch(/Clearing the baked database copies failed|try the clear again/)
    expect(process.exitCode).toBeUndefined()
  })

  it('a dry-run listing that fails is worded as a listing failure', async () => {
    clearBaked.mockRejectedValue(new Error('Could not read environment "production": boom'))
    await deployCommand('production', { ...base, dryRun: true }, { clearBaked })
    expect(out()).toContain(
      'Could not list the queued database copies: Could not read environment "production": boom'
    )
    expect(out()).not.toMatch(/Clearing the baked database copies failed/)
    expect(process.exitCode).toBeUndefined()
  })

  it('items that fail to clear are reported, but the deploy still succeeds', async () => {
    clearBaked.mockResolvedValue({ cleared: 1, skipped: 0, failed: 1, waiting: 0 })
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(out()).toMatch(/1 database copy could not be cleared; the deploy itself succeeded/)
    expect(process.exitCode).toBeUndefined()
  })

  it('flushes the WordPress cache again after a clear that cleared something', async () => {
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(m.connect).toHaveBeenCalledTimes(1)
    expect(m.flush).toHaveBeenCalledTimes(1)
    expect(m.disconnect).toHaveBeenCalledTimes(1)
    expect(m.connect.mock.invocationCallOrder[0]).toBeLessThan(m.flush.mock.invocationCallOrder[0])
    expect(m.flush.mock.invocationCallOrder[0]).toBeLessThan(
      m.disconnect.mock.invocationCallOrder[0]
    )
    expect(out()).toContain('WordPress cache flushed again after the clear')
    expect(process.exitCode).toBeUndefined()
  })

  it('does not flush again when nothing was cleared, the cache flush is off, or the environment is sftp', async () => {
    const flushCache = vi.fn(async () => true)
    clearBaked.mockResolvedValue({ cleared: 0, skipped: 1, failed: 0, waiting: 0 })
    await deployCommand(
      'production',
      { ...base, force: true, clearBaked: true },
      { clearBaked, flushCache }
    )
    clearBaked.mockResolvedValue({ cleared: 2, skipped: 0, failed: 0, waiting: 0 })
    m.envConfig.current = {
      type: 'ssh',
      host: 'example.test',
      remotePath: '/r',
      postDeploy: { clearCache: false },
    }
    await deployCommand(
      'production',
      { ...base, force: true, clearBaked: true },
      { clearBaked, flushCache }
    )
    m.envConfig.current = { type: 'sftp', host: 'example.test', remotePath: '/r' }
    await deployCommand(
      'production',
      { ...base, force: true, clearBaked: true },
      { clearBaked, flushCache }
    )
    expect(clearBaked).toHaveBeenCalledTimes(3)
    expect(flushCache).not.toHaveBeenCalled()
  })

  it('a flush after the clear that fails is reported, and the deploy still succeeds', async () => {
    const flushCache = vi.fn(async () => {
      throw new Error('connection reset')
    })
    await deployCommand(
      'production',
      { ...base, force: true, clearBaked: true },
      { clearBaked, flushCache }
    )
    expect(flushCache).toHaveBeenCalledWith(m.envConfig.current)
    expect(out()).toContain(
      'Could not flush the WordPress cache after the clear; run wp cache flush on the site. The deploy itself succeeded.'
    )
    expect(out()).toContain('Deployment successful!')
    expect(process.exitCode).toBeUndefined()

    logged = []
    m.flush.mockResolvedValue(false)
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(out()).toContain('Could not flush the WordPress cache after the clear')
    expect(process.exitCode).toBeUndefined()
  })

  it('keeps exit code 0 when none of the queued items were found on the site', async () => {
    clearBaked.mockResolvedValue({
      cleared: 0,
      skipped: 2,
      failed: 0,
      waiting: 0,
      notFound: ['template:single', 'styles'],
    })
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(out()).toContain('Deployment successful!')
    expect(process.exitCode).toBeUndefined()
  })

  it('skips clearing on an ftp environment with a one-line note', async () => {
    m.envConfig.current = { type: 'ftp', host: 'example.test', remotePath: '/r' }
    await deployCommand('production', { ...base, force: true, clearBaked: true }, { clearBaked })
    expect(clearBaked).not.toHaveBeenCalled()
    expect(logged.filter((l) => /database cop/.test(l))).toHaveLength(1)
    expect(out()).toContain('Deployment successful!')
    expect(process.exitCode).toBeUndefined()
  })
})

describe('deploy exit code', () => {
  it('is 0 after a clean deploy', async () => {
    await deployCommand('production', { ...base, force: true }, { clearBaked, interactive: false })
    expect(out()).toContain('Deployment successful!')
    expect(process.exitCode).toBeUndefined()
  })

  it('is 1 when the deployer reports failure', async () => {
    m.deploy.mockResolvedValue({ success: false, errorMessage: 'upload failed', duration: 1 })
    await deployCommand('production', { ...base, force: true }, { clearBaked })
    expect(out()).toContain('upload failed')
    expect(process.exitCode).toBe(1)
  })

  it('is 1 when the deploy throws', async () => {
    m.deploy.mockRejectedValue(new Error('connection reset'))
    await deployCommand('production', { ...base, force: true }, { clearBaked })
    expect(out()).toContain('connection reset')
    expect(process.exitCode).toBe(1)
  })

  it('is 1 when validation fails, and does not say the deploy succeeded', async () => {
    m.deploy.mockResolvedValue({
      success: true,
      filesUploaded: 1,
      duration: 1000,
      validation: { success: false, checks: [{ name: 'HTTP', passed: false }] },
    })
    await deployCommand('production', { ...base, force: true }, { clearBaked })
    expect(out()).toContain('Deployment failed validation')
    expect(out()).not.toContain('Deployment successful!')
    expect(process.exitCode).toBe(1)
  })

  it('is 1 when the environment does not exist', async () => {
    m.envConfig.current = undefined as unknown as Record<string, unknown>
    await deployCommand('production', { ...base, force: true }, { clearBaked })
    expect(m.deploy).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('is 1 for a local environment', async () => {
    m.envConfig.current = { type: 'local' }
    await deployCommand('production', { ...base, force: true }, { clearBaked })
    expect(m.deploy).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })
})
