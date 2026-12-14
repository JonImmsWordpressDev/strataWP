import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { DeployConfigManager, type EnvironmentConfig } from '../deploy-config'

const SECRET = 'hunter2-do-not-write-me'

function env(overrides: Partial<EnvironmentConfig> = {}): EnvironmentConfig {
  return {
    type: 'sftp',
    host: 'example.com',
    port: 22,
    username: 'deploy',
    remotePath: '/var/www/theme',
    buildBefore: true,
    ...overrides,
  }
}

describe('DeployConfigManager', () => {
  let home: string
  let project: string
  let globalPath: string
  let projectPath: string

  beforeEach(async () => {
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-deploy-home-'))
    project = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-deploy-project-'))
    vi.spyOn(os, 'homedir').mockReturnValue(home)
    globalPath = path.join(home, '.stratawp', 'deploy-config.json')
    projectPath = path.join(project, '.stratawp-deploy.json')
    process.env.STRATAWP_TEST_DEPLOY_PASSWORD = SECRET
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    delete process.env.STRATAWP_TEST_DEPLOY_PASSWORD
    await fs.remove(home)
    await fs.remove(project)
  })

  const manager = () => new DeployConfigManager(project, { loadDotEnv: false })

  it('resolves ${VAR} references when loading', async () => {
    await manager().saveEnvironment(
      'production',
      env({ password: '${STRATAWP_TEST_DEPLOY_PASSWORD}' })
    )

    const loaded = await manager().loadEnvironment('production')
    expect(loaded?.password).toBe(SECRET)
  })

  it('never writes a resolved secret when another environment is saved', async () => {
    await manager().saveEnvironment(
      'production',
      env({ password: '${STRATAWP_TEST_DEPLOY_PASSWORD}' })
    )
    await manager().saveEnvironment('staging', env({ host: 'staging.example.com' }))

    const raw = await fs.readFile(globalPath, 'utf8')
    expect(raw).not.toContain(SECRET)
    expect(JSON.parse(raw).environments.production.password).toBe(
      '${STRATAWP_TEST_DEPLOY_PASSWORD}'
    )
  })

  it('never writes a resolved secret when an environment is deleted', async () => {
    await manager().saveEnvironment(
      'production',
      env({ password: '${STRATAWP_TEST_DEPLOY_PASSWORD}' })
    )
    await manager().saveEnvironment('staging', env())
    await manager().deleteEnvironment('staging')

    const raw = await fs.readFile(globalPath, 'utf8')
    expect(raw).not.toContain(SECRET)
    expect(JSON.parse(raw).environments).toEqual({
      production: expect.objectContaining({ password: '${STRATAWP_TEST_DEPLOY_PASSWORD}' }),
    })
  })

  it('deletes an environment from the file it lives in, without copying the project config to the global file', async () => {
    await manager().saveEnvironment('production', env(), true)
    await manager().saveEnvironment('staging', env(), true)

    await manager().deleteEnvironment('staging')

    expect(Object.keys((await fs.readJSON(projectPath)).environments)).toEqual(['production'])
    expect(await fs.pathExists(globalPath)).toBe(false)
  })

  it('saving to the global file does not pull in project environments', async () => {
    await manager().saveEnvironment(
      'project-only',
      env({ password: '${STRATAWP_TEST_DEPLOY_PASSWORD}' }),
      true
    )

    await manager().saveEnvironment('production', env())

    const global = await fs.readJSON(globalPath)
    expect(Object.keys(global.environments)).toEqual(['production'])
    expect(JSON.stringify(global)).not.toContain(SECRET)
  })

  it.skipIf(process.platform === 'win32')(
    'writes config files readable by the owner only (0600)',
    async () => {
      await manager().saveEnvironment('production', env({ password: 'plain' }))
      await manager().saveEnvironment('production', env({ password: 'plain' }), true)

      expect((await fs.stat(globalPath)).mode & 0o777).toBe(0o600)
      expect((await fs.stat(projectPath)).mode & 0o777).toBe(0o600)
    }
  )

  it.skipIf(process.platform === 'win32')(
    'tightens permissions on an existing world-readable config when saving',
    async () => {
      await fs.ensureDir(path.dirname(globalPath))
      await fs.writeJSON(globalPath, {
        version: '1.0',
        environments: {},
        defaults: { buildCommand: 'pnpm build', deployIgnore: [], deployInclude: [] },
      })
      await fs.chmod(globalPath, 0o644)

      await manager().saveEnvironment('production', env())

      expect((await fs.stat(globalPath)).mode & 0o777).toBe(0o600)
    }
  )
})
