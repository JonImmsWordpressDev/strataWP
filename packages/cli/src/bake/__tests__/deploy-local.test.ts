import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'

const execaMock = vi.hoisted(() => vi.fn())
vi.mock('execa', () => ({ execa: execaMock }))

const snapshotMock = vi.hoisted(() => ({
  createSnapshot: vi.fn().mockResolvedValue({ id: 'x' }),
}))
vi.mock('@stratawp/sync', () => ({
  SnapshotManager: class {
    createSnapshot = snapshotMock.createSnapshot
  },
}))

import { deployCommand } from '../../commands/deploy/index'

let tmp: string
let originalHome: string | undefined

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'bake-deploy-'))
  originalHome = process.env.HOME
  process.env.HOME = path.join(tmp, 'home')
  vi.spyOn(process, 'cwd').mockReturnValue(tmp)
  await fs.writeJSON(path.join(tmp, '.stratawp-deploy.json'), {
    version: '1.0',
    environments: { local: { type: 'local', buildBefore: true, wpCli: 'wp' } },
    defaults: { buildCommand: 'pnpm build', deployIgnore: [], deployInclude: [] },
  })
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  if (originalHome === undefined) delete process.env.HOME
  else process.env.HOME = originalHome
  await fs.remove(tmp)
})

describe('deployCommand with a local environment', () => {
  it('refuses before building or taking a snapshot', async () => {
    const log = vi.spyOn(console, 'log')
    await deployCommand('local', { build: true })
    expect(execaMock).not.toHaveBeenCalled()
    expect(snapshotMock.createSnapshot).not.toHaveBeenCalled()
    expect(log.mock.calls.flat().join('\n')).toMatch(/local environments are for bake/)
  })
})
