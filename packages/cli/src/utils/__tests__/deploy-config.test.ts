import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import {
  DeployConfigManager,
  deploySecretVar,
  globalFallbackRefusal,
  isThemeDirectory,
  unresolvedEnvReferences,
  unresolvedEnvRefusal,
  type EnvironmentConfig,
} from '../deploy-config'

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

  it('reports the ${VAR} references load() could not resolve', async () => {
    await manager().saveEnvironment(
      'production',
      env({
        password: '${STRATAWP_TEST_DEPLOY_PASSWORD}',
        passphrase: '${STRATAWP_TEST_DEPLOY_MISSING}',
      })
    )

    const loaded = await manager().loadEnvironment('production')
    expect(loaded && unresolvedEnvReferences(loaded)).toEqual(['STRATAWP_TEST_DEPLOY_MISSING'])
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

describe('isThemeDirectory', () => {
  let dir: string

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-theme-dir-'))
  })

  afterEach(async () => {
    await fs.remove(dir)
  })

  it('is true for a style.css with a Theme Name header', async () => {
    await fs.writeFile(path.join(dir, 'style.css'), '/*\nTheme Name: Acme\nAuthor: A\n*/\n')
    expect(await isThemeDirectory(dir)).toBe(true)
  })

  it('accepts a header written as a comment block with leading stars', async () => {
    await fs.writeFile(path.join(dir, 'style.css'), '/**\n * Theme Name: Acme\n */\n')
    expect(await isThemeDirectory(dir)).toBe(true)
  })

  it('is false without style.css, or with one that names no theme', async () => {
    expect(await isThemeDirectory(dir)).toBe(false)
    await fs.writeFile(path.join(dir, 'style.css'), 'body { color: red }\n')
    expect(await isThemeDirectory(dir)).toBe(false)
    await fs.writeFile(path.join(dir, 'style.css'), '/*\nTheme Name:\n*/\n')
    expect(await isThemeDirectory(dir)).toBe(false)
  })
})

describe('deploySecretVar', () => {
  it('names a shell-safe .env variable', () => {
    expect(deploySecretVar('production', 'PASSWORD')).toBe('STRATAWP_DEPLOY_PRODUCTION_PASSWORD')
    expect(deploySecretVar('my-staging.2', 'PASSPHRASE')).toBe(
      'STRATAWP_DEPLOY_MY_STAGING_2_PASSPHRASE'
    )
    expect(deploySecretVar('---', 'PASSWORD')).toBe('STRATAWP_DEPLOY_ENV_PASSWORD')
  })
})

describe('DeployConfigManager setup target', () => {
  let home: string
  let project: string

  beforeEach(async () => {
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-deploy-home-'))
    project = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-deploy-project-'))
    vi.spyOn(os, 'homedir').mockReturnValue(home)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await fs.remove(home)
    await fs.remove(project)
  })

  const manager = () => new DeployConfigManager(project, { loadDotEnv: false })

  it("targets the theme's own file in a theme folder", async () => {
    await fs.writeFile(path.join(project, 'style.css'), '/*\nTheme Name: Acme\n*/\n')
    expect(await manager().setupTarget()).toEqual({
      scope: 'project',
      path: path.join(project, '.stratawp-deploy.json'),
    })
  })

  it('targets the global file anywhere else', async () => {
    expect(await manager().setupTarget()).toEqual({
      scope: 'global',
      path: path.join(home, '.stratawp', 'deploy-config.json'),
    })
  })

  it('still reads the global file while the theme has no project file', async () => {
    await fs.writeFile(path.join(project, 'style.css'), '/*\nTheme Name: Acme\n*/\n')
    await manager().saveEnvironment('production', env())
    expect(await manager().listEnvironments()).toEqual(['production'])
    expect(await manager().activeConfigPath()).toBe(
      path.join(home, '.stratawp', 'deploy-config.json')
    )

    await manager().saveEnvironment('staging', env(), true)
    expect(await manager().listEnvironments()).toEqual(['staging'])
    expect(await manager().activeConfigPath()).toBe(path.join(project, '.stratawp-deploy.json'))
  })

  it('lists one file at a time and seeds the project file from picked global environments', async () => {
    await manager().saveEnvironment('live', env({ password: '${LIVE_PASSWORD}' }))
    await manager().saveEnvironment('other', env())
    expect(await manager().environmentNames(false)).toEqual(['live', 'other'])
    expect(await manager().environmentNames(true)).toEqual([])

    await manager().seedProjectFromGlobal(['live'])
    const seeded = await fs.readJson(path.join(project, '.stratawp-deploy.json'))
    expect(Object.keys(seeded.environments)).toEqual(['live'])
    expect(seeded.environments.live.password).toBe('${LIVE_PASSWORD}')
    expect(seeded.defaults.buildCommand).toBe('pnpm build')

    // Never overwrites a project file that exists.
    await manager().seedProjectFromGlobal(['other'])
    expect(await manager().environmentNames(true)).toEqual(['live'])
  })
})

describe('globalFallbackRefusal', () => {
  const theme = '/home/me/sites/my-theme'
  const global = '/home/me/.stratawp/deploy-config.json'

  it.each([
    '/var/www/wp-content/themes/my-theme',
    '/var/www/wp-content/themes/my-theme/',
    'C:\\inetpub\\wp-content\\themes\\my-theme',
  ])('allows a remotePath ending in the theme folder name: %s', (remotePath) => {
    expect(globalFallbackRefusal('production', { remotePath }, theme, global)).toBeNull()
  })

  it.each([
    ['another theme', '/var/www/wp-content/themes/other-theme'],
    ['a name that only ends the same', '/var/www/wp-content/themes/not-my-theme'],
    ['the themes folder', '/var/www/wp-content/themes'],
    ['no remotePath', undefined],
  ])('refuses %s, naming the path and how to fix it', (_label, remotePath) => {
    const refusal = globalFallbackRefusal('production', { remotePath }, theme, global)
    expect(refusal).toContain(global)
    expect(refusal).toContain(remotePath ?? 'not set')
    expect(refusal).toContain('(my-theme)')
    expect(refusal).toContain('stratawp deploy:setup')
    expect(refusal).toContain('--use-global-config')
  })
})

describe('unresolvedEnvReferences', () => {
  it('is empty when every value is literal or resolved', () => {
    expect(unresolvedEnvReferences(env({ password: 'secret' }))).toEqual([])
  })

  it('lists each unresolved reference once, including database URLs', () => {
    const config = env({
      host: '${DEPLOY_HOST}',
      password: '${DEPLOY_PASSWORD}',
      passphrase: '${DEPLOY_PASSWORD}',
      database: { enabled: true, localUrl: 'http://local.test', remoteUrl: '${REMOTE_URL}' },
    })
    expect(unresolvedEnvReferences(config)).toEqual([
      'DEPLOY_HOST',
      'DEPLOY_PASSWORD',
      'REMOTE_URL',
    ])
  })
})

describe('unresolvedEnvRefusal', () => {
  it('is null when nothing is unresolved', () => {
    expect(unresolvedEnvRefusal('production', env())).toBeNull()
  })

  it('names the environment and every unresolved variable', () => {
    const refusal = unresolvedEnvRefusal(
      'production',
      env({ password: '${A_PASSWORD}', passphrase: '${A_PASSPHRASE}' })
    )
    expect(refusal).toContain('"production"')
    expect(refusal).toContain('${A_PASSWORD}, ${A_PASSPHRASE}')
  })
})
