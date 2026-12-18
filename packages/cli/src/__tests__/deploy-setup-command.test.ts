import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import prompts from 'prompts'

const m = vi.hoisted(() => ({ tested: [] as Array<Record<string, unknown>> }))

vi.mock('ora', () => ({
  default: () => ({
    start() {
      return this
    },
    succeed() {},
    fail() {},
    warn() {},
  }),
}))
vi.mock('../deployers/ftp', () => ({
  FTPDeployer: class {
    constructor(config: Record<string, unknown>) {
      m.tested.push(config)
    }
    async testConnection() {
      return true
    }
  },
}))
vi.mock('../deployers/ssh', () => ({
  SSHDeployer: class {
    constructor(config: Record<string, unknown>) {
      m.tested.push(config)
    }
    async testConnection() {
      return true
    }
  },
}))

import { setupCommand } from '../commands/deploy/setup'

const SECRET = 'typed-secret-never-saved'

describe('deploy:setup', () => {
  let home: string
  let cwd: string
  let globalPath: string
  let projectPath: string
  let output: string

  beforeEach(async () => {
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-setup-home-'))
    cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-setup-cwd-'))
    vi.spyOn(os, 'homedir').mockReturnValue(home)
    vi.spyOn(process, 'cwd').mockReturnValue(cwd)
    output = ''
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      output += `${args.join(' ')}\n`
    })
    globalPath = path.join(home, '.stratawp', 'deploy-config.json')
    projectPath = path.join(cwd, '.stratawp-deploy.json')
    m.tested.length = 0
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await fs.remove(home)
    await fs.remove(cwd)
  })

  const theme = () => fs.writeFile(path.join(cwd, 'style.css'), '/*\nTheme Name: Acme\n*/\n')

  /** Answers for an SFTP environment, in prompt order. */
  const sftpAnswers = (name: string) => [
    name, // environment name
    'sftp', // type
    'sftp.example.com', // host
    22, // port
    'deploy', // username
    SECRET, // password, for the connection test only
    '/var/www/wp-content/themes/acme', // remote path
    true, // build before deploy
    false, // database search-replace
  ]

  it("saves to the theme's .stratawp-deploy.json, not the global file", async () => {
    await theme()
    prompts.inject(sftpAnswers('production'))
    await setupCommand()

    expect(await fs.pathExists(globalPath)).toBe(false)
    const saved = await fs.readJson(projectPath)
    expect(Object.keys(saved.environments)).toEqual(['production'])
    expect(output).toContain(`Saved "production" to ${projectPath}`)
  })

  it('saves the password as a ${VAR} reference and tests with the typed one', async () => {
    await theme()
    prompts.inject(sftpAnswers('my-staging'))
    await setupCommand()

    const raw = await fs.readFile(projectPath, 'utf8')
    expect(raw).not.toContain(SECRET)
    expect(JSON.parse(raw).environments['my-staging'].password).toBe(
      '${STRATAWP_DEPLOY_MY_STAGING_PASSWORD}'
    )
    expect(m.tested[0]?.password).toBe(SECRET)
    expect(output).toContain('STRATAWP_DEPLOY_MY_STAGING_PASSWORD=')
  })

  it('saves an SSH key passphrase as a ${VAR} reference', async () => {
    await theme()
    prompts.inject([
      'production',
      'ssh',
      'ssh.example.com',
      22,
      'deploy',
      'key', // auth method
      '~/.ssh/id_ed25519',
      true, // has a passphrase
      SECRET, // passphrase, for the connection test only
      false, // rsync
      '/var/www/wp-content/themes/acme',
      '', // backup directory: default
      true,
      false,
    ])
    await setupCommand()

    const raw = await fs.readFile(projectPath, 'utf8')
    expect(raw).not.toContain(SECRET)
    const saved = JSON.parse(raw).environments.production
    expect(saved.passphrase).toBe('${STRATAWP_DEPLOY_PRODUCTION_PASSPHRASE}')
    expect(saved.password).toBeUndefined()
    expect(m.tested[0]?.passphrase).toBe(SECRET)
  })

  it('turns on deleteRemoved for a new environment', async () => {
    await theme()
    prompts.inject(sftpAnswers('production'))
    await setupCommand()

    expect((await fs.readJson(projectPath)).environments.production.deleteRemoved).toBe(true)
  })

  it('does not see environments another theme saved in the global file', async () => {
    await fs.outputJson(globalPath, {
      version: '1.0',
      environments: { production: { type: 'sftp', host: 'other-theme.example.com' } },
      defaults: { buildCommand: 'npm run build', deployIgnore: [], deployInclude: [] },
    })
    await theme()
    // "production" exists only globally, so there is no "reconfigure?" question.
    prompts.inject(sftpAnswers('production'))
    await setupCommand()

    const saved = await fs.readJson(projectPath)
    expect(saved.environments.production.host).toBe('sftp.example.com')
    expect(output).not.toContain('already exists')
    // The global file is left as it was.
    expect((await fs.readJson(globalPath)).environments.production.host).toBe(
      'other-theme.example.com'
    )
  })

  it('copies the global environments the user picks into the new project file', async () => {
    await fs.outputJson(globalPath, {
      version: '1.0',
      environments: {
        live: { type: 'sftp', host: 'live.example.com', password: '${LIVE_PASSWORD}' },
        other: { type: 'sftp', host: 'other.example.com' },
      },
      defaults: { buildCommand: 'npm run build', deployIgnore: ['x/'], deployInclude: ['y/**'] },
    })
    await theme()
    prompts.inject([...sftpAnswers('staging'), ['live']])
    await setupCommand()

    expect(output).toContain('no longer reads the global')
    const saved = await fs.readJson(projectPath)
    expect(Object.keys(saved.environments).sort()).toEqual(['live', 'staging'])
    expect(saved.environments.live.password).toBe('${LIVE_PASSWORD}')
    expect(saved.defaults.buildCommand).toBe('npm run build')
  })

  it('saves to the global file outside a theme folder, and says so', async () => {
    prompts.inject(sftpAnswers('production'))
    await setupCommand()

    expect(await fs.pathExists(projectPath)).toBe(false)
    expect((await fs.readJson(globalPath)).environments.production.host).toBe('sftp.example.com')
    expect(output).toContain('This folder is not a theme')
    expect(output).toContain(`Saved "production" to ${globalPath}`)
  })
})
