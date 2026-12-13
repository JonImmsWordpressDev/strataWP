import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { bakePlanCommand } from '../commands/bake'
import { BakeError } from '../bake'
import { committedAt, snapshot } from '../bake/__tests__/fixtures/snapshot'

const dirs: string[] = []

function theme(extra: Record<string, string> = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-cmd-'))
  dirs.push(dir)
  const files: Record<string, string> = {
    'style.css': '/*\nTheme Name: Example Theme\n*/',
    'templates/page.html': 'page file',
    'parts/header.html': 'header file',
    'parts/footer.html': 'footer file',
    'templates/single.html': 'single file',
    'templates/archive.html': 'archive file',
    'templates/front-page.html': 'front-page file',
    '.stratawp-deploy.json': JSON.stringify({
      environments: { local: { type: 'local', wpCli: 'wp' } },
    }),
    ...extra,
  }
  for (const [rel, content] of Object.entries(files)) {
    fs.outputFileSync(path.join(dir, rel), content)
  }
  return dir
}

let logged: string[] = []
function capture() {
  logged = []
  vi.spyOn(console, 'log').mockImplementation((...a) => void logged.push(a.join(' ')))
  vi.spyOn(console, 'error').mockImplementation((...a) => void logged.push(a.join(' ')))
}
const out = () => logged.join('\n')
const readSite = vi.fn(async () => snapshot)

afterEach(() => {
  dirs.splice(0).forEach((d) => fs.removeSync(d))
  vi.restoreAllMocks()
  readSite.mockClear()
  process.exitCode = undefined
})

describe('bakePlanCommand', () => {
  it('prints the plan as text', async () => {
    capture()
    await bakePlanCommand('local', {}, { readSite, committedAt, cwd: theme() })
    expect(out()).toContain('Drift: 6 item(s)')
    expect(process.exitCode).toBeUndefined()
  })

  it('uses the directory name as the theme slug unless --theme is given', async () => {
    capture()
    const cwd = theme()
    await bakePlanCommand('local', {}, { readSite, committedAt, cwd })
    expect(readSite).toHaveBeenLastCalledWith(expect.anything(), path.basename(cwd))
    await bakePlanCommand('local', { theme: 'other-theme' }, { readSite, committedAt, cwd })
    expect(readSite).toHaveBeenLastCalledWith(expect.anything(), 'other-theme')
  })

  it('--json prints only the JSON', async () => {
    capture()
    await bakePlanCommand('local', { json: true }, { readSite, committedAt, cwd: theme() })
    expect(logged).toHaveLength(1)
    expect(JSON.parse(logged[0]).driftCount).toBe(6)
  })

  it('refuses to run in the monorepo root', async () => {
    capture()
    await bakePlanCommand(
      'local',
      {},
      { readSite, committedAt, cwd: theme({ 'pnpm-workspace.yaml': 'packages: []' }) }
    )
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/theme directory/)
    expect(readSite).not.toHaveBeenCalled()
  })

  it('refuses to run outside a theme', async () => {
    capture()
    await bakePlanCommand(
      'local',
      {},
      { readSite, committedAt, cwd: theme({ 'style.css': '/* nope */' }) }
    )
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/theme directory/)
  })

  it('rejects --only fonts', async () => {
    capture()
    await bakePlanCommand('local', { only: 'fonts' }, { readSite, committedAt, cwd: theme() })
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/later bake phase/)
  })

  it('rejects unknown --only values and lists the valid ones', async () => {
    capture()
    await bakePlanCommand('local', { only: 'parts,bogus' }, { readSite, committedAt, cwd: theme() })
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/templates, parts, styles/)
  })

  it('limits the plan with --only', async () => {
    capture()
    await bakePlanCommand(
      'local',
      { only: 'parts', json: true },
      { readSite, committedAt, cwd: theme() }
    )
    const plan = JSON.parse(logged[0])
    expect(plan.items.map((i: { key: string }) => i.key)).toEqual(['part:header', 'part:footer'])
  })

  it('prints a BakeError in red and sets the exit code', async () => {
    capture()
    const failing = vi.fn(async () => {
      throw new BakeError('boom')
    })
    await bakePlanCommand('local', {}, { readSite: failing, committedAt, cwd: theme() })
    expect(process.exitCode).toBe(1)
    expect(out()).toContain('boom')
  })

  it('fails on a malformed manifest before reading the site', async () => {
    capture()
    await bakePlanCommand(
      'local',
      {},
      { readSite, committedAt, cwd: theme({ '.stratawp-bake.json': '{nope' }) }
    )
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/stratawp-bake\.json.*not valid JSON/)
    expect(readSite).not.toHaveBeenCalled()
  })

  it('rethrows other errors', async () => {
    capture()
    const failing = vi.fn(async () => {
      throw new Error('unexpected')
    })
    await expect(
      bakePlanCommand('local', {}, { readSite: failing, committedAt, cwd: theme() })
    ).rejects.toThrow('unexpected')
  })
})
