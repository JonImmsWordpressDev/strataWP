import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { loadBakeEnvironment } from '../environment'
import { BakeError } from '../errors'
import { createDeployer } from '../../commands/deploy/index'

let tmp: string
let themeDir: string
let originalHome: string | undefined

async function writeConfig(environments: Record<string, unknown>) {
  await fs.writeJSON(path.join(themeDir, '.stratawp-deploy.json'), {
    version: '1.0',
    environments,
    defaults: { buildCommand: 'pnpm build', deployIgnore: [], deployInclude: [] },
  })
}

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'bake-env-'))
  themeDir = path.join(tmp, 'theme')
  await fs.ensureDir(themeDir)
  originalHome = process.env.HOME
  process.env.HOME = path.join(tmp, 'home')
})

afterEach(async () => {
  if (originalHome === undefined) delete process.env.HOME
  else process.env.HOME = originalHome
  await fs.remove(tmp)
})

describe('loadBakeEnvironment', () => {
  it('splits a local wpCli command line into argv', async () => {
    await writeConfig({
      local: {
        type: 'local',
        wpCli: 'pnpm --dir ../.. exec wp-env run cli wp',
        wpPath: '/var/www',
      },
    })
    const env = await loadBakeEnvironment(themeDir, 'local')
    expect(env).toEqual({
      name: 'local',
      kind: 'local',
      wpCli: ['pnpm', '--dir', '../..', 'exec', 'wp-env', 'run', 'cli', 'wp'],
      wpPath: '/var/www',
    })
  })

  it('rejects a local environment without wpCli', async () => {
    await writeConfig({ local: { type: 'local' } })
    const err = await loadBakeEnvironment(themeDir, 'local').catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toMatch(/wpCli/)
    expect(err.message).toMatch(/local/)
  })

  it('treats sftp and ssh as ssh and reads wpPath from postDeploy', async () => {
    await writeConfig({
      prod: {
        type: 'sftp',
        host: 'example.com',
        port: 22,
        username: 'u',
        remotePath: '/x',
        buildBefore: false,
        postDeploy: { wpRootPath: '/srv/wp' },
      },
    })
    const env = await loadBakeEnvironment(themeDir, 'prod')
    expect(env.kind).toBe('ssh')
    expect(env.wpPath).toBe('/srv/wp')
  })

  it('rejects ftp environments', async () => {
    await writeConfig({ old: { type: 'ftp', host: 'example.com' } })
    const err = await loadBakeEnvironment(themeDir, 'old').catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toMatch(/ssh or local/)
    expect(err.message).toMatch(/old/)
  })

  it('rejects an unknown environment name', async () => {
    await writeConfig({})
    const err = await loadBakeEnvironment(themeDir, 'nope').catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toMatch(/not found/)
    expect(err.message).toMatch(/nope/)
  })
})

describe('deploy createDeployer', () => {
  it('refuses local environments', () => {
    expect(() => createDeployer({ type: 'local' })).toThrow(/local environments are for bake/)
  })
})
