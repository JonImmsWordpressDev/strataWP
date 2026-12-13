import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { execaSync } from 'execa'
import { bakeCommand, bakePlanCommand } from '../commands/bake'
import { BakeError } from '../bake'
import { committedAt, snapshot } from '../bake/__tests__/fixtures/snapshot'
import { INTER, STYLES_RECORD, fontBytes, stylesSnapshot } from '../bake/__tests__/fixtures/bake'

const T = '2026-11-20T12:00:00Z'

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
    expect(out()).toMatch(/fonts are baked with the styles, templates and parts that use them/)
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

function gitTheme(): string {
  const dir = theme({ 'theme.json': '{"version": 3}\n' })
  const git = (...args: string[]) =>
    execaSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=T', ...args], { cwd: dir })
  git('init', '-q')
  git('add', '-A')
  git('commit', '-q', '-m', 'init')
  return dir
}

function snapshotOf(dir: string): Record<string, string> {
  const result: Record<string, string> = {}
  const walk = (d: string) => {
    for (const name of fs.readdirSync(d)) {
      if (name === '.git') continue
      const abs = path.join(d, name)
      if (fs.statSync(abs).isDirectory()) walk(abs)
      else result[path.relative(dir, abs)] = fs.readFileSync(abs, 'utf8')
    }
  }
  walk(dir)
  return result
}

describe('bakeCommand', () => {
  const deps = (cwd: string, extra = {}) => ({
    readSite,
    committedAt,
    cwd,
    interactive: false,
    now: () => '2026-12-13T00:00:00.000Z',
    ...extra,
  })

  it('--accept-suggested --yes-to-safe writes the files and the manifest', async () => {
    capture()
    const cwd = gitTheme()
    await bakeCommand('local', { acceptSuggested: true, yesToSafe: true }, deps(cwd))
    expect(process.exitCode).toBeUndefined()
    expect(fs.existsSync(path.join(cwd, '.stratawp-bake.json'))).toBe(true)
    expect(fs.readFileSync(path.join(cwd, 'templates/page.html'), 'utf8')).not.toBe('page file')
    expect(out()).toMatch(/baked \d+/i)
    expect(fs.existsSync(path.join(cwd, '.stratawp-bake-staging'))).toBe(false)
  })

  it('decides the Global Styles item like a template: a conflict without a TTY is unresolved', async () => {
    capture()
    const styled = vi.fn(async () => ({
      ...snapshot,
      globalStyles: {
        content:
          '{"version": 3, "isGlobalStylesUserThemeJSON": true, "styles": {"color": {"background": "#fff"}}}',
        modifiedGmt: '2026-08-09T12:00:00Z',
      },
    }))
    await bakeCommand(
      'local',
      { acceptSuggested: true, yesToSafe: true, dryRun: true },
      deps(gitTheme(), { readSite: styled })
    )
    expect(out()).toMatch(/theme\.json +file has no commit date +→ CONFLICT/)
    expect(out()).toContain('Unresolved: styles')
    expect(process.exitCode).toBe(1)
  })

  it('--dry-run writes nothing and prints the paths', async () => {
    capture()
    const cwd = gitTheme()
    const before = snapshotOf(cwd)
    await bakeCommand('local', { acceptSuggested: true, yesToSafe: true, dryRun: true }, deps(cwd))
    expect(snapshotOf(cwd)).toEqual(before)
    expect(out()).toContain('templates/page.html')
    expect(process.exitCode).toBeUndefined()
  })

  it('fails on uncommitted target files, writes nothing, and --force goes ahead', async () => {
    capture()
    const cwd = gitTheme()
    fs.writeFileSync(path.join(cwd, 'templates/page.html'), 'edited locally')
    const before = snapshotOf(cwd)
    await bakeCommand('local', { acceptSuggested: true, yesToSafe: true }, deps(cwd))
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/uncommitted[\s\S]*--force/)
    expect(out()).toContain('templates/page.html')
    expect(snapshotOf(cwd)).toEqual(before)

    process.exitCode = undefined
    await bakeCommand('local', { acceptSuggested: true, yesToSafe: true, force: true }, deps(cwd))
    expect(process.exitCode).toBeUndefined()
    expect(fs.existsSync(path.join(cwd, '.stratawp-bake.json'))).toBe(true)
  })

  it('--dry-run reports uncommitted files as a warning, not a failure', async () => {
    capture()
    const cwd = gitTheme()
    fs.writeFileSync(path.join(cwd, 'templates/page.html'), 'edited locally')
    await bakeCommand('local', { acceptSuggested: true, yesToSafe: true, dryRun: true }, deps(cwd))
    expect(process.exitCode).toBeUndefined()
    expect(out()).toMatch(/uncommitted/)
  })

  it('non-interactive: a conflict stays unresolved (exit 1) while the rest is applied', async () => {
    capture()
    const cwd = gitTheme()
    const manifest = {
      version: 1,
      environments: {
        local: {
          items: {
            'template:page': {
              dbHash: 'old-db',
              fileHash: 'old-file',
              bakedAt: '2026-01-01T00:00:00Z',
              resolution: 'bake',
            },
          },
        },
      },
    }
    fs.writeFileSync(path.join(cwd, '.stratawp-bake.json'), JSON.stringify(manifest))
    await bakeCommand('local', { acceptSuggested: true, yesToSafe: true, force: true }, deps(cwd))
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/unresolved/i)
    expect(fs.readFileSync(path.join(cwd, 'templates/page.html'), 'utf8')).toBe('page file')
    expect(fs.readFileSync(path.join(cwd, 'parts/footer.html'), 'utf8')).not.toBe('footer file')
    expect(fs.existsSync(path.join(cwd, '.stratawp-bake.json'))).toBe(true)
  })

  it('a cancelled prompt writes nothing and exits 1', async () => {
    capture()
    const cwd = gitTheme()
    const before = snapshotOf(cwd)
    const ask = vi.fn(async () => undefined as unknown as boolean)
    await bakeCommand('local', {}, deps(cwd, { interactive: true, ask }))
    expect(process.exitCode).toBe(1)
    expect(out()).toContain('Bake cancelled; nothing was written.')
    expect(snapshotOf(cwd)).toEqual(before)
  })

  it('runs twice in a row: the second bake, without --force, writes nothing', async () => {
    capture()
    const cwd = gitTheme()
    await bakeCommand('local', { acceptSuggested: true, yesToSafe: true }, deps(cwd))
    const git = (...args: string[]) =>
      execaSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=T', ...args], { cwd })
    git('add', '-A')
    git('commit', '-q', '-m', 'bake')
    const after = snapshotOf(cwd)
    logged = []
    await bakeCommand('local', { acceptSuggested: true, yesToSafe: true }, deps(cwd))
    expect(snapshotOf(cwd)).toEqual(after)
    expect(out()).toContain('Nothing to bake.')
    expect(process.exitCode).toBeUndefined()
  })

  it('without a theme.json: writes the new part, never theme.json, and prints the note', async () => {
    capture()
    const cwd = gitTheme()
    fs.removeSync(path.join(cwd, 'theme.json'))
    fs.removeSync(path.join(cwd, 'parts/footer.html'))
    execaSync('git', ['add', '-A'], { cwd })
    execaSync(
      'git',
      ['-c', 'user.email=t@example.com', '-c', 'user.name=T', 'commit', '-q', '-m', 'no tj'],
      { cwd }
    )
    await bakeCommand('local', { acceptSuggested: true, yesToSafe: true, only: 'parts' }, deps(cwd))
    expect(fs.existsSync(path.join(cwd, 'theme.json'))).toBe(false)
    expect(fs.existsSync(path.join(cwd, 'parts/footer.html'))).toBe(true)
    expect(out()).toMatch(/theme\.json not found.*"name":"footer"/)
  })

  it('dry run uses conditional wording; unresolved items print "Nothing written."', async () => {
    capture()
    await bakeCommand(
      'local',
      { acceptSuggested: true, yesToSafe: true, dryRun: true },
      deps(gitTheme())
    )
    expect(out()).toMatch(/Would bake 3, would clear 3/)
    capture()
    await bakeCommand('local', {}, deps(gitTheme()))
    expect(out()).toContain('Nothing written.')
    expect(out()).not.toContain('Nothing to bake.')
  })

  it('--only fonts says fonts are baked with what uses them and exits 1', async () => {
    capture()
    await bakeCommand('local', { only: 'fonts' }, deps(gitTheme()))
    expect(out()).toMatch(/fonts are baked with the styles, templates and parts that use them/)
    expect(process.exitCode).toBe(1)
    expect(readSite).not.toHaveBeenCalled()
  })

  it('labels flags after a bake with database lines, and the next plan shows them by file line', async () => {
    const header = '<!-- wp:navigation {"ref":6} /-->\n<!-- wp:navigation {"ref":12} /-->'
    const flagged = vi.fn(async () => ({
      ...snapshot,
      templates: snapshot.templates.map((t) =>
        t.slug === 'header' ? { ...t, content: header } : t
      ),
    }))
    const cwd = gitTheme()
    const flag = 'flag part:header: menu database line 2: menu 12 not found on the site'

    capture()
    const opts = { acceptSuggested: true, yesToSafe: true, only: 'parts' }
    await bakeCommand('local', { ...opts, dryRun: true }, deps(cwd, { readSite: flagged }))
    expect(out()).toContain(flag)

    capture()
    await bakeCommand('local', opts, deps(cwd, { readSite: flagged }))
    expect(out()).toContain(flag)
    // the inlined menu 6 adds two lines above the kept reference
    expect(fs.readFileSync(path.join(cwd, 'parts/header.html'), 'utf8').split('\n')[3]).toBe(
      '<!-- wp:navigation {"ref":12} /-->'
    )

    capture()
    await bakePlanCommand('local', {}, { readSite: flagged, committedAt, cwd })
    expect(out()).toContain(
      'Open flags (still site-specific in the theme):\n  parts/header.html line 4: menu menu 12'
    )
  })

  describe('Global Styles and fonts', () => {
    const styled = vi.fn(async () => stylesSnapshot)
    const readFontFiles = vi.fn(async (_env: unknown, names: string[]) => {
      return new Map<string, Buffer | Error>(names.map((n) => [n, fontBytes(n)]))
    })
    const download = vi.fn(async (_url: string): Promise<Buffer> => {
      throw new BakeError('no network in tests')
    })
    const fontDeps = (cwd: string, extra = {}) =>
      deps(cwd, {
        readSite: styled,
        readFontFiles,
        downloadFont: download,
        committedAt: async (rel: string) =>
          rel === 'theme.json' ? '2026-08-10T09:00:00+00:00' : committedAt(rel),
        ...extra,
      })
    const opts = { acceptSuggested: true, yesToSafe: true, only: 'styles' }
    const stylesTheme = () => {
      const dir = gitTheme()
      fs.writeFileSync(path.join(dir, 'theme.json'), '{\n  "version": 3\n}\n')
      const git = (...args: string[]) =>
        execaSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=T', ...args], {
          cwd: dir,
        })
      git('add', '-A')
      git('commit', '-q', '-m', 'tj')
      return dir
    }

    afterEach(() => {
      styled.mockClear()
      readFontFiles.mockClear()
      download.mockClear()
    })

    it('writes the font files, theme.json and the manifest; a second run after committing writes nothing', async () => {
      capture()
      const cwd = stylesTheme()
      await bakeCommand('local', opts, fontDeps(cwd))
      expect(process.exitCode).toBeUndefined()
      expect(readFontFiles).toHaveBeenCalledTimes(1)
      const font = path.join(cwd, 'assets/fonts/inter-400.woff2')
      expect(fs.readFileSync(font).equals(fontBytes('inter-400.woff2'))).toBe(true)
      expect(fs.readFileSync(path.join(cwd, 'theme.json'), 'utf8')).toContain(
        'file:./assets/fonts/inter-400.woff2'
      )
      expect(fs.existsSync(path.join(cwd, '.stratawp-bake.json'))).toBe(true)
      expect(out()).toContain('Copied fonts:')

      execaSync('git', ['add', '-A'], { cwd })
      execaSync(
        'git',
        ['-c', 'user.email=t@example.com', '-c', 'user.name=T', 'commit', '-q', '-m', 'bake'],
        { cwd }
      )
      const after = snapshotOf(cwd)
      logged = []
      await bakeCommand('local', opts, fontDeps(cwd))
      expect(snapshotOf(cwd)).toEqual(after)
      expect(out()).toContain('Nothing to bake.')
      expect(process.exitCode).toBeUndefined()
    })

    it('--dry-run writes nothing, fetches nothing and prints the font paths and sources', async () => {
      capture()
      const cwd = stylesTheme()
      const before = snapshotOf(cwd)
      await bakeCommand('local', { ...opts, dryRun: true }, fontDeps(cwd))
      expect(snapshotOf(cwd)).toEqual(before)
      expect(readFontFiles).not.toHaveBeenCalled()
      expect(download).not.toHaveBeenCalled()
      expect(out()).toContain('assets/fonts/inter-400.woff2')
      expect(out()).toContain('site file inter-400.woff2')
      expect(out()).toMatch(/theme\.json top-level keys touched: .*settings/)
      expect(process.exitCode).toBeUndefined()
    })

    it('a download failure flags the font, bakes the rest and does not change the exit code', async () => {
      capture()
      const remote = {
        ...INTER,
        faces: INTER.faces.map((f) => ({
          ...f,
          file: null,
          src: `https://fonts.example.com/${f.file}`,
        })),
      }
      const hosted = vi.fn(async () => ({ ...stylesSnapshot, fonts: [remote] }))
      const cwd = stylesTheme()
      await bakeCommand('local', opts, fontDeps(cwd, { readSite: hosted }))
      expect(download).toHaveBeenCalled()
      expect(out()).toContain('flag font inter')
      expect(out()).toContain('no network in tests')
      expect(fs.existsSync(path.join(cwd, 'assets/fonts'))).toBe(false)
      expect(fs.existsSync(path.join(cwd, '.stratawp-bake.json'))).toBe(true)
      expect(fs.readFileSync(path.join(cwd, 'theme.json'), 'utf8')).not.toContain('https://')
      expect(process.exitCode).toBeUndefined()
    })

    it('a hosted font that failed to copy is still listed by the next plan', async () => {
      capture()
      const record = JSON.parse(STYLES_RECORD)
      record.settings.typography.fontFamilies.custom = [
        {
          slug: 'lora',
          name: 'Lora',
          fontFamily: 'Lora, serif',
          fontFace: [
            {
              fontFamily: 'Lora',
              fontWeight: '400',
              fontStyle: 'normal',
              src: ['https://fonts.example.com/lora.woff2'],
            },
          ],
        },
      ]
      record.styles.typography.fontFamily = 'var:preset|font-family|lora'
      const hosted = vi.fn(async () => ({
        ...stylesSnapshot,
        globalStyles: { content: JSON.stringify(record), modifiedGmt: T },
        fonts: [],
      }))
      const cwd = stylesTheme()
      await bakeCommand('local', opts, fontDeps(cwd, { readSite: hosted }))
      expect(out()).toContain('flag font lora')
      expect(out()).toContain('still reference var:preset|font-family|lora')
      expect(fs.readFileSync(path.join(cwd, 'theme.json'), 'utf8')).toContain(
        'var:preset|font-family|lora'
      )
      execaSync('git', ['add', '-A'], { cwd })
      execaSync(
        'git',
        ['-c', 'user.email=t@example.com', '-c', 'user.name=T', 'commit', '-q', '-m', 'bake'],
        { cwd }
      )

      logged = []
      await bakePlanCommand('local', { json: true }, fontDeps(cwd, { readSite: hosted }))
      const plan = JSON.parse(logged[0])
      expect(
        plan.items.find((i: { key: string }) => i.key === 'styles').classification.status
      ).toBe('in-step')
      expect(plan.fonts.needed).toEqual(['assets/fonts/lora-400-normal.woff2'])
    })

    it('"show both" on a styles conflict prints the record and theme.json settings and styles', async () => {
      capture()
      const conflicted = vi.fn(async () => ({
        ...snapshot,
        templates: [],
        globalStyles: {
          content: '{"version": 3, "styles": {"color": {"background": "#abcdef"}}}',
          modifiedGmt: T,
        },
      }))
      const cwd = gitTheme()
      fs.writeFileSync(
        path.join(cwd, 'theme.json'),
        '{"version": 3, "settings": {"layout": {"contentSize": "640px"}}}\n'
      )
      let shown = false
      const ask = vi.fn(async (q: { kind: string }) => {
        if (q.kind === 'confirm') return true
        if (!shown) {
          shown = true
          return 'show' as const
        }
        return 'skip' as const
      })
      await bakeCommand(
        'local',
        { only: 'styles', dryRun: true },
        deps(cwd, { readSite: conflicted, interactive: true, ask })
      )
      expect(shown).toBe(true)
      const text = out()
      expect(text).not.toContain('(not on the site)')
      expect(text).toMatch(/database version \(local\)[\s\S]*"background": "#abcdef"/)
      expect(text).toMatch(/file version \(theme\.json\)[\s\S]*"contentSize": "640px"/)
      expect(text).not.toMatch(/file version \(theme\.json\)[\s\S]*"version": 3/)
    })

    it('flags URLs in the styles after a bake, and the next plan shows them by theme.json line', async () => {
      capture()
      const bg = 'https://example.com/wp-content/uploads/2026/01/bg.jpg'
      const record = JSON.parse(STYLES_RECORD)
      record.styles.background = { backgroundImage: { url: bg } }
      const withBg = vi.fn(async () => ({
        ...stylesSnapshot,
        globalStyles: { content: JSON.stringify(record), modifiedGmt: T },
      }))
      const cwd = stylesTheme()
      await bakeCommand('local', opts, fontDeps(cwd, { readSite: withBg }))
      expect(out()).toContain(`flag styles: uploads-url database line 1: ${bg}`)
      logged = []
      await bakePlanCommand('local', {}, fontDeps(cwd, { readSite: withBg }))
      const line = fs
        .readFileSync(path.join(cwd, 'theme.json'), 'utf8')
        .split('\n')
        .findIndex((l) => l.includes(bg))
      expect(out()).toContain(`  theme.json line ${line + 1}: uploads-url ${bg}`)
    })

    it('a failing site font read flags the fonts without aborting', async () => {
      capture()
      const failing = vi.fn(async () => {
        throw new BakeError('wp eval failed')
      })
      const cwd = stylesTheme()
      await bakeCommand('local', opts, fontDeps(cwd, { readFontFiles: failing }))
      expect(out()).toContain('flag font inter')
      expect(out()).toContain('wp eval failed')
      expect(process.exitCode).toBeUndefined()
    })
  })
})
