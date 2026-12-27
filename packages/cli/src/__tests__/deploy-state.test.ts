import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'

// deploy with the real config loader, manifest store and file filter; only the
// deployer (network) and the UI helpers are stubbed. HOME points at a temp dir,
// so ~/.stratawp/deployments is never the real one.

const m = vi.hoisted(() => ({ deploy: vi.fn(), home: { current: '' } }))

vi.mock('ora', () => ({
  default: () => {
    const spinner: Record<string, unknown> = { text: '' }
    for (const key of ['start', 'succeed', 'fail', 'warn', 'stop']) spinner[key] = () => spinner
    return spinner
  },
}))
vi.mock('execa', () => ({ execa: vi.fn() }))
vi.mock('prompts', () => ({ default: vi.fn() }))
vi.mock('../deployers/ssh', () => ({
  SSHDeployer: class {
    setProgressCallback = () => {}
    deploy = m.deploy
  },
}))
vi.mock('../deployers/ftp', () => ({ FTPDeployer: class {} }))
vi.mock('@stratawp/sync', () => ({ SnapshotManager: class {} }))

import { deployCommand } from '../commands/deploy/index'
import { rollbackCommand } from '../commands/rollback'
import { FileFilter, isNeverDeployed } from '../utils/file-filter'
import { DEFAULT_DEPLOY_DEFAULTS, resolveDeployDefaults } from '../utils/deploy-config'

const dirs: string[] = []
const tmp = (prefix: string) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)))
  dirs.push(dir)
  return dir
}

/** A theme with the documented project config: environments only, no `defaults` block. */
function theme(host: string): string {
  const dir = tmp('deploy-state-theme-')
  const files: Record<string, string> = {
    'style.css': '/*\nTheme Name: State Test\n*/',
    'functions.php': '<?php',
    'theme.json': '{"version":3}',
    'templates/index.html': '<!-- wp:post-content /-->',
    'vendor/stratawp/core/src/Theme.php': '<?php // core',
    'dist/js/main.abc.js': 'console.log(1)',
    'src/js/main.ts': 'console.log(1)',
    '.env': 'STRATAWP_DEPLOY_PASSWORD=hunter2',
    '.stratawp-sync.json': '{"password":"hunter2"}',
    '.stratawp-snapshots/backup-production-1.sql.gz': 'dump',
    '.stratawp-deploy.json': JSON.stringify({
      version: '1.0',
      environments: {
        production: { type: 'ssh', host, port: 22, username: 'u', remotePath: '/var/www/theme' },
      },
    }),
  }
  for (const [rel, content] of Object.entries(files))
    fs.outputFileSync(path.join(dir, rel), content)
  return dir
}

let logged: string[] = []
let cwd: string
beforeEach(() => {
  cwd = process.cwd()
  m.home.current = tmp('deploy-state-home-')
  vi.spyOn(os, 'homedir').mockImplementation(() => m.home.current)
  logged = []
  vi.spyOn(console, 'log').mockImplementation((...a) => void logged.push(a.join(' ')))
  m.deploy.mockReset()
  m.deploy.mockImplementation(async (files: unknown[]) => ({
    success: true,
    filesUploaded: files.length,
    duration: 1,
  }))
})
afterEach(() => {
  process.chdir(cwd)
  dirs.splice(0).forEach((d) => fs.removeSync(d))
  vi.restoreAllMocks()
  process.exitCode = undefined
})

const run = (dir: string, options: Record<string, unknown> = {}) => {
  process.chdir(dir)
  return deployCommand('production', { force: true, build: false, backup: false, ...options })
}
const uploaded = (call: number) =>
  (m.deploy.mock.calls[call][0] as Array<{ relativePath: string }>).map((f) => f.relativePath)

describe('deploy state and file selection', () => {
  it('works with the documented config (no defaults block) and uploads only theme files', async () => {
    await run(theme('203.0.113.10'))
    expect(process.exitCode).toBeUndefined()
    const files = uploaded(0)
    expect(files).toEqual(
      expect.arrayContaining(['style.css', 'functions.php', 'vendor/stratawp/core/src/Theme.php'])
    )
    for (const secret of ['.env', '.stratawp-sync.json', '.stratawp-deploy.json']) {
      expect(files).not.toContain(secret)
    }
    expect(files.some((f) => f.startsWith('.stratawp-snapshots'))).toBe(false)
    expect(files.some((f) => f.startsWith('src/'))).toBe(false)
  })

  it('does not treat a failed deploy as the next baseline', async () => {
    const dir = theme('203.0.113.10')
    m.deploy.mockResolvedValueOnce({ success: false, errorMessage: 'ECONNREFUSED', duration: 1 })
    await run(dir)
    expect(process.exitCode).toBe(1)
    process.exitCode = undefined
    await run(dir)
    expect(uploaded(1)).toEqual(uploaded(0))
    expect(uploaded(1).length).toBeGreaterThan(3)
  })

  it('only uploads changed files after a successful deploy of the same project', async () => {
    const dir = theme('203.0.113.10')
    await run(dir)
    fs.outputFileSync(path.join(dir, 'functions.php'), '<?php // changed')
    await run(dir)
    expect(uploaded(1)).toEqual(['functions.php'])
  })

  it('uploads every file on the first deploy after a rollback', async () => {
    const dir = theme('203.0.113.10')
    await run(dir)
    fs.outputFileSync(path.join(dir, 'functions.php'), '<?php // changed')
    await run(dir)
    expect(uploaded(1)).toEqual(['functions.php'])

    const backupDir = '/home/u/.stratawp-backups/theme'
    const restored = vi.fn(async () => ({ previousPath: undefined }))
    await rollbackCommand(
      'production',
      '1',
      { force: true },
      {
        interactive: false,
        themeDir: dir,
        createDeployer: () =>
          ({
            connect: async () => {},
            disconnect: async () => {},
            listBackups: async () => [
              { id: 'backup-1', path: `${backupDir}/backup-1`, created: 1 },
            ],
            backupLocations: async () => ({ current: backupDir, legacy: backupDir }),
            rollbackTo: restored,
          }) as never,
      }
    )
    expect(restored).toHaveBeenCalledWith(`${backupDir}/backup-1`)
    expect(process.exitCode).toBeUndefined()
    expect(logged.join('\n')).toContain('the next deploy\n  uploads every file')

    await run(dir)
    expect(uploaded(2)).toEqual(uploaded(0))
    expect(uploaded(2)).toContain('functions.php')
    expect(uploaded(2).length).toBeGreaterThan(3)
  })

  describe('files removed locally', () => {
    const setDeleteRemoved = (dir: string, value: boolean) => {
      const file = path.join(dir, '.stratawp-deploy.json')
      const config = fs.readJsonSync(file)
      config.environments.production.deleteRemoved = value
      fs.writeJsonSync(file, config)
    }
    const deployOptions = (call: number) => m.deploy.mock.calls[call][1]

    it('are deleted when deleteRemoved is true', async () => {
      const dir = theme('203.0.113.10')
      setDeleteRemoved(dir, true)
      await run(dir)
      fs.removeSync(path.join(dir, 'templates/index.html'))
      await run(dir)
      expect(deployOptions(1).deleteOrphaned).toBe(true)
      expect(deployOptions(1).orphanedFiles.map((f: any) => f.relativePath)).toEqual([
        'templates/index.html',
      ])
    })

    it('stay, with a notice naming how many, when deleteRemoved is not set', async () => {
      const dir = theme('203.0.113.10')
      await run(dir)
      fs.removeSync(path.join(dir, 'templates/index.html'))
      await run(dir)
      expect(deployOptions(1).deleteOrphaned).toBe(false)
      expect(logged.join('\n')).toContain('1 file removed locally will stay on the server')
    })

    it('are listed by --dry-run', async () => {
      const dir = theme('203.0.113.10')
      setDeleteRemoved(dir, true)
      await run(dir)
      fs.removeSync(path.join(dir, 'templates/index.html'))
      logged = []
      await run(dir, { dryRun: true })
      expect(m.deploy).toHaveBeenCalledTimes(1)
      const out = logged.join('\n')
      expect(out).toContain('Files to delete from the server:')
      expect(out).toContain('/var/www/theme/templates/index.html')
    })
  })

  it('keeps two projects that share an environment name apart', async () => {
    await run(theme('203.0.113.10'))
    const second = theme('203.0.113.20')
    await run(second)
    expect(uploaded(1)).toEqual(uploaded(0))
    expect(uploaded(1)).toContain('vendor/stratawp/core/src/Theme.php')
  })
})

describe('deploy from a theme with no project config', () => {
  /** A theme folder named `name` with no .stratawp-deploy.json, and a global config. */
  function globalOnly(name: string, remotePath: string): string {
    const dir = path.join(tmp('deploy-global-'), name)
    fs.outputFileSync(path.join(dir, 'style.css'), '/*\nTheme Name: Global Test\n*/')
    fs.outputFileSync(path.join(dir, 'functions.php'), '<?php')
    fs.outputJSONSync(path.join(m.home.current, '.stratawp', 'deploy-config.json'), {
      version: '1.0',
      environments: {
        production: { type: 'ssh', host: '203.0.113.10', port: 22, username: 'u', remotePath },
      },
    })
    return dir
  }

  it("refuses another theme's global environment and deploys nothing", async () => {
    await run(globalOnly('my-theme', '/var/www/wp-content/themes/other-theme'))
    expect(process.exitCode).toBe(1)
    expect(m.deploy).not.toHaveBeenCalled()
    const out = logged.join('\n')
    expect(out).toContain('/var/www/wp-content/themes/other-theme')
    expect(out).toContain('stratawp deploy:setup')
    expect(out).toContain('--use-global-config')
  })

  it('deploys when the global remotePath ends in the theme folder name', async () => {
    await run(globalOnly('my-theme', '/var/www/wp-content/themes/my-theme'))
    expect(process.exitCode).toBeUndefined()
    expect(uploaded(0)).toContain('functions.php')
  })

  it('deploys to any global environment with --use-global-config', async () => {
    await run(globalOnly('my-theme', '/var/www/wp-content/themes/other-theme'), {
      useGlobalConfig: true,
    })
    expect(process.exitCode).toBeUndefined()
    expect(uploaded(0)).toContain('functions.php')
  })
})

describe('isNeverDeployed', () => {
  it.each([
    '.env',
    '.env.production',
    'inc/.env',
    '.stratawp-deploy.json',
    '.stratawp-sync.json',
    '.stratawp-bake.json',
    '.stratawp-snapshots/backup-production-1.sql.gz',
    '.stratawp-backups/theme/x.php',
    'dist/dump.sql',
    'auth.json',
  ])('refuses %s', (file) => expect(isNeverDeployed(file)).toBe(true))

  it.each(['style.css', 'environment.php', 'inc/envelope.php', 'dist/js/main.js', 'theme.json'])(
    'allows %s',
    (file) => expect(isNeverDeployed(file)).toBe(false)
  )
})

// What an AI agent writes or keeps in a theme while building a site: its
// protocol and notes, the handoff, the content seed script, the local wp-env
// config, screenshots and the files `pnpm ai:setup` writes.
const AGENT_FILES = [
  '.wp-env.json',
  '.wp-env.override.json',
  'HANDOFF.md',
  'AGENTS.md',
  '.aiignore',
  '.ai/site-brief.md',
  '.ai/site-seed.sh',
  '.ai/agent-state.md',
  '.ai/skills/site-build/SKILL.md',
  // Would match the default include patterns (`*.php`, `theme.json`) by name.
  '.ai/scratch.php',
  '.ai/theme.json',
  '.stratawp/screenshots/screenshot.png',
  'CLAUDE.md',
  'GEMINI.md',
  '.cursor/rules/theme.mdc',
  '.windsurf/rules/theme.md',
  '.claude/settings.local.json',
  '.github/copilot-instructions.md',
  'inc/CLAUDE.md',
  'CLAUDE.local.md',
  'inc/CLAUDE.local.md',
  '.mcp.json',
  'inc/.mcp.json',
]

// The same names in other capitals. A separate list: on a case-insensitive file
// system they would be the same files as the ones above.
const AGENT_FILES_OTHER_CASE = [
  '.WP-ENV.json',
  '.Wp-Env.Override.JSON',
  '.AIignore',
  '.AI/scratch.php',
  '.Claude/settings.php',
  '.CURSOR/rules/theme.php',
  '.Windsurf/rules/theme.php',
  '.StrataWP/screenshots/screenshot.png',
  '.github/Copilot-Instructions.md',
  'inc/claude.LOCAL.md',
  'inc/.MCP.json',
]

describe('agent files never deploy', () => {
  it.each([...AGENT_FILES, ...AGENT_FILES_OTHER_CASE])('refuses %s', (file) =>
    expect(isNeverDeployed(file)).toBe(true)
  )

  it.each([
    'readme.txt',
    'inc/handoff.php',
    'patterns/agents.php',
    'assets/ai/logo.svg',
    'assets/wp-env.json',
    '.github/workflows/release.yml',
  ])('allows %s', (file) => expect(isNeverDeployed(file)).toBe(false))

  it.each([
    ['the default patterns', resolveDeployDefaults(null), AGENT_FILES],
    ['no patterns at all', { deployInclude: [], deployIgnore: [] }, AGENT_FILES],
    ['other capitals', { deployInclude: [], deployIgnore: [] }, AGENT_FILES_OTHER_CASE],
  ])('are left out of the deploy file list with %s', async (_label, defaults, agentFiles) => {
    const dir = tmp('deploy-agent-files-')
    for (const rel of ['style.css', 'functions.php', ...agentFiles]) {
      fs.outputFileSync(path.join(dir, rel), rel)
    }
    const filter = new FileFilter(dir, {
      include: defaults.deployInclude,
      exclude: defaults.deployIgnore,
    })
    const files = await filter.scanDirectory('/remote')
    expect(files.map((f) => f.relativePath).sort()).toEqual(['functions.php', 'style.css'])
  })
})

describe('resolveDeployDefaults', () => {
  it('fills a missing or partial defaults block from the deploy:setup defaults', () => {
    expect(resolveDeployDefaults(null)).toEqual(DEFAULT_DEPLOY_DEFAULTS)
    expect(resolveDeployDefaults({})).toEqual(DEFAULT_DEPLOY_DEFAULTS)
    expect(resolveDeployDefaults({ defaults: { buildCommand: 'npm run build' } })).toEqual({
      ...DEFAULT_DEPLOY_DEFAULTS,
      buildCommand: 'npm run build',
    })
    expect(
      resolveDeployDefaults({ defaults: { deployInclude: ['dist/**'] } }).deployInclude
    ).toEqual(['dist/**'])
  })
})
