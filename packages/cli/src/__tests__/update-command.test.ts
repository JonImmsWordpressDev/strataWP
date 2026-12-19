import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  checkPackageUpdates,
  updateCommands,
  updateOutcomes,
  type PackageVersion,
} from '../utils/update-checker'

// stratawp update moves every @stratawp/* package to the registry's latest, across 0.x minors
// and majors (which a caret range never crosses), reports installed versions before and after,
// and exits 1 when a package did not move.

const m = vi.hoisted(() => ({ execa: vi.fn() }))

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

const { updateCommand } = await import('../commands/update')

let dir: string
let home: string
let logs: string[]
const originalHome = process.env.HOME

function writeTheme(devDependencies: Record<string, string>, installed: Record<string, string>) {
  fs.writeJsonSync(path.join(dir, 'package.json'), { name: 'theme', devDependencies })
  install(installed)
}

function install(installed: Record<string, string>) {
  for (const [name, version] of Object.entries(installed)) {
    fs.outputJsonSync(path.join(dir, 'node_modules', name, 'package.json'), { name, version })
  }
}

function registry(latest: Record<string, string>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const name = decodeURIComponent(url.split('/').pop() ?? '')
      return latest[name]
        ? { ok: true, json: async () => ({ 'dist-tags': { latest: latest[name] } }) }
        : { ok: false }
    })
  )
}

/** pnpm add: rewrite the ranges in package.json and install the versions they name. */
function pnpmAddInstalls(override: Record<string, string> = {}) {
  m.execa.mockImplementation(async (_cmd: string, args: string[]) => {
    const pkgPath = path.join(dir, 'package.json')
    const pkg = fs.readJsonSync(pkgPath)
    const section = args.includes('-D') ? 'devDependencies' : 'dependencies'
    for (const spec of args.filter((a) => a.startsWith('@stratawp/'))) {
      const at = spec.lastIndexOf('@')
      const name = spec.slice(0, at)
      const range = spec.slice(at + 1)
      pkg[section] = { ...pkg[section], [name]: range }
      install({ [name]: override[name] ?? range.replace(/^\^/, '') })
    }
    fs.writeJsonSync(pkgPath, pkg)
    return { exitCode: 0 }
  })
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-update-'))
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-home-'))
  process.env.HOME = home
  vi.spyOn(process, 'cwd').mockReturnValue(dir)
  logs = []
  vi.spyOn(console, 'log').mockImplementation((...args) => void logs.push(args.join(' ')))
  vi.spyOn(console, 'error').mockImplementation((...args) => void logs.push(args.join(' ')))
  process.exitCode = undefined
  m.execa.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  process.env.HOME = originalHome
  process.exitCode = undefined
  fs.removeSync(dir)
  fs.removeSync(home)
})

describe('stratawp update', () => {
  it('moves a 0.x package across minors and rewrites its range', async () => {
    writeTheme({ '@stratawp/vite-plugin': '^0.6.0' }, { '@stratawp/vite-plugin': '0.6.2' })
    registry({ '@stratawp/vite-plugin': '0.7.1' })
    pnpmAddInstalls()

    await updateCommand({ force: true })

    expect(m.execa).toHaveBeenCalledWith('pnpm', ['add', '-D', '@stratawp/vite-plugin@^0.7.1'], {
      cwd: dir,
      stdio: 'pipe',
    })
    expect(fs.readJsonSync(path.join(dir, 'package.json')).devDependencies).toEqual({
      '@stratawp/vite-plugin': '^0.7.1',
    })
    expect(logs.join('\n')).toContain('@stratawp/vite-plugin: 0.6.2 -> 0.7.1')
    expect(process.exitCode).toBeUndefined()
  })

  it('crosses a major and keeps dependencies and devDependencies in their sections', async () => {
    fs.writeJsonSync(path.join(dir, 'package.json'), {
      dependencies: { '@stratawp/headless': '^1.4.0' },
      devDependencies: { '@stratawp/cli': '^2.5.0' },
    })
    install({ '@stratawp/headless': '1.4.0', '@stratawp/cli': '2.5.3' })
    registry({ '@stratawp/headless': '2.0.0', '@stratawp/cli': '3.0.3' })
    pnpmAddInstalls()

    await updateCommand({ force: true })

    expect(m.execa.mock.calls.map((c) => c[1])).toEqual([
      ['add', '@stratawp/headless@^2.0.0'],
      ['add', '-D', '@stratawp/cli@^3.0.3'],
    ])
    const pkg = fs.readJsonSync(path.join(dir, 'package.json'))
    expect(pkg.dependencies).toEqual({ '@stratawp/headless': '^2.0.0' })
    expect(pkg.devDependencies).toEqual({ '@stratawp/cli': '^3.0.3' })
    expect(logs.join('\n')).toContain('@stratawp/cli: 2.5.3 -> 3.0.3')
    expect(process.exitCode).toBeUndefined()
  })

  it('exits 1 and says so when the install fails', async () => {
    writeTheme({ '@stratawp/vite-plugin': '^0.6.0' }, { '@stratawp/vite-plugin': '0.6.2' })
    registry({ '@stratawp/vite-plugin': '0.7.1' })
    m.execa.mockRejectedValue(new Error('ERR_PNPM_FETCH_404'))

    await updateCommand({ force: true })

    const out = logs.join('\n')
    expect(out).toContain('@stratawp/vite-plugin: 0.6.2 -> 0.6.2 (expected 0.7.1)')
    expect(out).toContain('ERR_PNPM_FETCH_404')
    expect(process.exitCode).toBe(1)
  })

  it('exits 1 when the install succeeds but a package stays behind', async () => {
    writeTheme(
      { '@stratawp/vite-plugin': '^0.6.0', '@stratawp/testing': '^0.5.0' },
      { '@stratawp/vite-plugin': '0.6.2', '@stratawp/testing': '0.5.0' }
    )
    registry({ '@stratawp/vite-plugin': '0.7.1', '@stratawp/testing': '0.6.0' })
    pnpmAddInstalls({ '@stratawp/vite-plugin': '0.6.2' })

    await updateCommand({ force: true })

    const out = logs.join('\n')
    expect(out).toContain('@stratawp/vite-plugin: 0.6.2 -> 0.6.2 (expected 0.7.1)')
    expect(out).toContain('@stratawp/testing: 0.5.0 -> 0.6.0')
    expect(process.exitCode).toBe(1)
  })

  it('--check reports the installed version and the version update would install', async () => {
    writeTheme({ '@stratawp/vite-plugin': '^0.6.0' }, { '@stratawp/vite-plugin': '0.6.2' })
    registry({ '@stratawp/vite-plugin': '0.7.1' })

    await updateCommand({ check: true })

    const row = logs.find((l) => l.startsWith('@stratawp/vite-plugin'))
    expect(row).toMatch(/0\.6\.2\s+.*0\.7\.1/)
    expect(m.execa).not.toHaveBeenCalled()

    const [plan] = (await checkPackageUpdates(path.join(dir, 'package.json'))).packages
    expect(updateCommands([plan])).toEqual([['add', '-D', '@stratawp/vite-plugin@^0.7.1']])
  })

  it('leaves workspace: and file: dependencies alone', async () => {
    writeTheme(
      { '@stratawp/vite-plugin': 'workspace:*', '@stratawp/testing': 'file:../testing.tgz' },
      {}
    )
    registry({ '@stratawp/vite-plugin': '0.7.1', '@stratawp/testing': '0.6.0' })

    const result = await checkPackageUpdates(path.join(dir, 'package.json'))

    expect(result.hasUpdates).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('update planning', () => {
  const pkg = (over: Partial<PackageVersion>): PackageVersion => ({
    name: '@stratawp/cli',
    current: '2.5.0',
    latest: '3.0.0',
    hasUpdate: true,
    section: 'devDependencies',
    ...over,
  })

  it('updateCommands groups packages by section', () => {
    expect(updateCommands([])).toEqual([])
    expect(
      updateCommands([
        pkg({ name: '@stratawp/a', latest: '0.7.0', section: 'dependencies' }),
        pkg({ name: '@stratawp/b', latest: '1.0.0' }),
        pkg({ name: '@stratawp/c', latest: '2.0.0' }),
      ])
    ).toEqual([
      ['add', '@stratawp/a@^0.7.0'],
      ['add', '-D', '@stratawp/b@^1.0.0', '@stratawp/c@^2.0.0'],
    ])
  })

  it('updateOutcomes is ok only when the installed version reached latest', () => {
    const outcomes = updateOutcomes(
      [pkg({ name: '@stratawp/a' }), pkg({ name: '@stratawp/b' }), pkg({ name: '@stratawp/c' })],
      { '@stratawp/a': '3.0.0', '@stratawp/b': '2.5.0', '@stratawp/c': null }
    )
    expect(outcomes.map((o) => [o.name, o.after, o.ok])).toEqual([
      ['@stratawp/a', '3.0.0', true],
      ['@stratawp/b', '2.5.0', false],
      ['@stratawp/c', null, false],
    ])
  })
})
