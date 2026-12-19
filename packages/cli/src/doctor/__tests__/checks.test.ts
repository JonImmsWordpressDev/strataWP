import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_ENGINES,
  checkBuild,
  checkComposerLock,
  checkCore,
  checkDeployConfig,
  checkDeployConfigMode,
  checkNode,
  checkPnpm,
  checkStyleHeaders,
  checkSyncConfig,
  checkThemeJson,
  checkWpCli,
  plaintextSecrets,
  readStyleHeader,
  runDoctor,
  syncPlaintextSecrets,
} from '../checks'
import type { CommandResult, DoctorEnv } from '../checks'

let root: string
let env: DoctorEnv

function write(relative: string, content: string): string {
  const file = join(root, relative)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
  return file
}

function commands(table: Record<string, CommandResult>): DoctorEnv['run'] {
  return async (command) => table[command] ?? { ok: false, stdout: '' }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'stratawp-doctor-'))
  mkdirSync(join(root, 'theme'))
  mkdirSync(join(root, 'home'))
  env = {
    themeDir: join(root, 'theme'),
    homeDir: join(root, 'home'),
    nodeVersion: '20.11.0',
    platform: 'linux',
    run: commands({ pnpm: { ok: true, stdout: '12.29.0\n' }, wp: { ok: true, stdout: '' } }),
  }
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('checkNode', () => {
  it('uses the StrataWP minimum when the theme has no engines', async () => {
    expect(await checkNode({ ...env, nodeVersion: '22.12.0' })).toMatchObject({ status: 'pass' })
    expect(await checkNode(env)).toMatchObject({ status: 'fail' })
  })

  it('uses the theme engines when present', async () => {
    write('theme/package.json', JSON.stringify({ engines: { node: '>=22' } }))
    const res = await checkNode(env)
    expect(res.status).toBe('fail')
    expect(res.message).toContain('package.json engines')
  })
})

describe('DEFAULT_ENGINES', () => {
  it('matches the engines in the StrataWP root package.json', () => {
    const rootPkg = JSON.parse(
      readFileSync(
        join(dirname(fileURLToPath(import.meta.url)), '../../../../../package.json'),
        'utf-8'
      )
    ) as { engines: Record<string, string> }
    expect(DEFAULT_ENGINES).toEqual({ node: rootPkg.engines.node, pnpm: rootPkg.engines.pnpm })
  })
})

describe('checkPnpm', () => {
  it('passes, fails on a too-old version, and fails when pnpm is missing', async () => {
    expect(await checkPnpm(env)).toMatchObject({ status: 'pass' })
    expect(
      await checkPnpm({ ...env, run: commands({ pnpm: { ok: true, stdout: '9.1.0' } }) })
    ).toMatchObject({ status: 'fail' })
    expect(await checkPnpm({ ...env, run: commands({}) })).toMatchObject({
      status: 'fail',
      message: 'pnpm was not found on PATH',
    })
  })
})

describe('checkStyleHeaders', () => {
  it('reads headers the way WordPress does', () => {
    const css = '/*\nTheme Name: X\nRequires PHP: 8.1 */\n'
    expect(readStyleHeader(css, 'Requires PHP')).toBe('8.1')
    expect(readStyleHeader(css, 'Requires at least')).toBeUndefined()
  })

  it('fails without style.css, warns on missing headers, passes with both', async () => {
    expect(await checkStyleHeaders(env)).toMatchObject({ status: 'fail' })
    write('theme/style.css', '/*\nTheme Name: X\nRequires PHP: 8.1\n*/')
    expect(await checkStyleHeaders(env)).toMatchObject({
      status: 'warn',
      message: 'missing Requires at least',
    })
    write('theme/style.css', '/*\nRequires PHP: 8.1\nRequires at least: 6.7\n*/')
    expect(await checkStyleHeaders(env)).toMatchObject({ status: 'pass' })
  })
})

describe('checkCore', () => {
  it('needs vendor/stratawp/core with its autoloader', async () => {
    expect((await checkCore(env)).message).toBe('vendor/stratawp/core is missing')
    mkdirSync(join(env.themeDir, 'vendor/stratawp/core'), { recursive: true })
    expect((await checkCore(env)).message).toBe('vendor/stratawp/core/autoload.php is missing')
    write('theme/vendor/stratawp/core/autoload.php', '<?php')
    expect(await checkCore(env)).toMatchObject({ status: 'pass' })
  })

  it('passes a core Composer installed without autoload.php (v2.5.0 and earlier)', async () => {
    write('theme/vendor/stratawp/core/src/Theme.php', '<?php')
    expect((await checkCore(env)).message).toBe('vendor/stratawp/core/autoload.php is missing')
    write('theme/vendor/autoload.php', '<?php')
    expect(await checkCore(env)).toMatchObject({
      status: 'pass',
      message: 'vendor/stratawp/core installed by Composer (loaded through vendor/autoload.php)',
    })
  })
})

describe('checkComposerLock', () => {
  it('passes a theme without composer.json or without a core requirement', async () => {
    expect(await checkComposerLock(env)).toMatchObject({
      status: 'pass',
      message: 'no composer.json',
    })
    write('theme/composer.json', JSON.stringify({ require: { php: '>=8.1' } }))
    expect(await checkComposerLock(env)).toMatchObject({
      status: 'pass',
      message: 'composer.json does not require stratawp/core',
    })
  })

  it('warns when core is required but composer.lock is missing, with the fix', async () => {
    write('theme/composer.json', JSON.stringify({ require: { 'stratawp/core': '~3.0.0' } }))
    const res = await checkComposerLock(env)
    expect(res.status).toBe('warn')
    expect(res.message).toContain('composer update stratawp/core')
    expect(res.message).toContain('run `composer install`')
    write('theme/composer.lock', '{}')
    expect(await checkComposerLock(env)).toMatchObject({
      status: 'pass',
      message: 'composer.lock found',
    })
  })

  it('fails on a composer.json that is not JSON', async () => {
    write('theme/composer.json', '{ "require": ')
    expect((await checkComposerLock(env)).message).toMatch(/^composer.json is not valid JSON/)
  })
})

describe('checkThemeJson', () => {
  it('fails when missing or not JSON', async () => {
    expect(await checkThemeJson(env)).toMatchObject({
      status: 'fail',
      message: 'theme.json is missing',
    })
    write('theme/theme.json', '{ "version": 3,')
    expect((await checkThemeJson(env)).message).toMatch(/^theme.json is not valid JSON/)
  })

  it('validates against the bundled schema', async () => {
    write('theme/theme.json', JSON.stringify({ version: 3, settings: { appearanceTools: true } }))
    expect(await checkThemeJson(env)).toMatchObject({ status: 'pass' })
    write('theme/theme.json', JSON.stringify({ version: 3, settings: { appearanceTools: 'yes' } }))
    const res = await checkThemeJson(env)
    expect(res.status).toBe('fail')
    expect(res.message).toContain('/settings')
  })

  it('passes the example themes', async () => {
    const examples = join(dirname(fileURLToPath(import.meta.url)), '../../../../../examples')
    for (const theme of ['basic-theme', 'advanced-theme', 'store-theme']) {
      const res = await checkThemeJson({ ...env, themeDir: join(examples, theme) })
      expect(res, theme).toMatchObject({ status: 'pass' })
    }
  })

  it('ships the same schema as the vite plugin', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const cliCopy = readFileSync(join(here, '../../../schemas/theme.schema.json'), 'utf-8')
    const pluginCopy = readFileSync(
      join(here, '../../../../vite-plugin/schemas/theme.schema.json'),
      'utf-8'
    )
    expect(cliCopy).toBe(pluginCopy)
  })
})

describe('checkBuild and checkWpCli', () => {
  it('warns without a manifest or WP-CLI', async () => {
    expect(await checkBuild(env)).toMatchObject({ status: 'warn' })
    write('theme/dist/.vite/manifest.json', '{}')
    expect(await checkBuild(env)).toMatchObject({ status: 'pass' })
    expect(await checkWpCli(env)).toMatchObject({ status: 'pass' })
    expect(await checkWpCli({ ...env, run: commands({}) })).toMatchObject({ status: 'warn' })
  })
})

describe('deploy config', () => {
  it('finds plaintext secrets but not ${VAR} references', () => {
    expect(
      plaintextSecrets({
        environments: {
          production: { password: '${PROD_PASS}', passphrase: 'hunter2' },
          staging: { password: 'secret' },
          local: { password: '' },
        },
      })
    ).toEqual(['production.passphrase', 'staging.password'])
    expect(plaintextSecrets(null)).toEqual([])
  })

  it('passes with no config, fails on unreadable JSON, warns on plaintext', async () => {
    expect(await checkDeployConfig(env)).toMatchObject({ status: 'pass' })
    write('theme/.stratawp-deploy.json', '{')
    expect(await checkDeployConfig(env)).toMatchObject({ status: 'fail' })
    write(
      'theme/.stratawp-deploy.json',
      JSON.stringify({ environments: { prod: { password: 'x' } } })
    )
    expect(await checkDeployConfig(env)).toMatchObject({
      status: 'warn',
      message: expect.stringContaining('.stratawp-deploy.json: prod.password'),
    })
  })

  it('wants the global config at mode 600', async () => {
    expect(await checkDeployConfigMode(env)).toMatchObject({ status: 'pass' })
    const file = write('home/.stratawp/deploy-config.json', '{"environments":{}}')
    chmodSync(file, 0o644)
    expect(await checkDeployConfigMode(env)).toMatchObject({ status: 'warn' })
    expect(await checkDeployConfigMode({ ...env, platform: 'win32' })).toMatchObject({
      status: 'pass',
    })
    chmodSync(file, 0o600)
    expect(await checkDeployConfigMode(env)).toMatchObject({ status: 'pass' })
  })
})

describe('sync config', () => {
  it('finds literal database passwords and SSH passphrases but not ${VAR} references', () => {
    expect(
      syncPlaintextSecrets({
        environments: {
          local: { database: { password: '' } },
          staging: { database: { password: '${STAGING_DB_PASS}' }, ssh: { passphrase: 'pp' } },
          production: { database: { password: 'hunter2' } },
        },
      })
    ).toEqual(['staging.ssh.passphrase', 'production.database.password'])
    expect(syncPlaintextSecrets(null)).toEqual([])
  })

  it('passes with no config, fails on unreadable JSON, warns on a literal password', async () => {
    expect(await checkSyncConfig(env)).toMatchObject({ status: 'pass' })
    write('theme/.stratawp-sync.json', '{')
    expect(await checkSyncConfig(env)).toMatchObject({ status: 'fail' })
    write(
      'theme/.stratawp-sync.json',
      JSON.stringify({ environments: { production: { database: { password: 'x' } } } })
    )
    expect(await checkSyncConfig(env)).toMatchObject({
      status: 'warn',
      message: expect.stringContaining('production.database.password'),
    })
    write(
      'theme/.stratawp-sync.json',
      JSON.stringify({ environments: { production: { database: { password: '${DB_PASS}' } } } })
    )
    expect(await checkSyncConfig(env)).toMatchObject({ status: 'pass' })
  })
})

describe('runDoctor', () => {
  it('runs every check in order', async () => {
    const ids = (await runDoctor(env)).map((r) => r.id)
    expect(ids).toEqual([
      'node',
      'pnpm',
      'style-headers',
      'core',
      'composer-lock',
      'theme-json',
      'build',
      'wp-cli',
      'deploy-config',
      'deploy-config-mode',
      'sync-config',
    ])
  })
})
