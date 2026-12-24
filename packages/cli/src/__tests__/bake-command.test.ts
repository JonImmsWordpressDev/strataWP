import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { execaSync } from 'execa'
import { bakeClearCommand, bakeCommand, bakePlanCommand, clearBaked } from '../commands/bake'
import { BakeError, normalise, sha256, stylesDbHash, userStyles } from '../bake'
import type { ClearCandidate, ClearResult, SiteSnapshot } from '../bake'
import { SAMPLE_PATTERN, committedAt, item, snapshot } from '../bake/__tests__/fixtures/snapshot'
import { INTER, STYLES_RECORD, fontBytes, stylesSnapshot } from '../bake/__tests__/fixtures/bake'
import { buildPnpmWorkspaceYaml } from '../minimal-files'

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
      {
        readSite,
        committedAt,
        cwd: theme({ 'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n" }),
      }
    )
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/monorepo root/)
    expect(readSite).not.toHaveBeenCalled()
  })

  it("runs in a scaffolded theme whose pnpm-workspace.yaml lists only the theme ('.')", async () => {
    capture()
    await bakePlanCommand(
      'local',
      {},
      { readSite, committedAt, cwd: theme({ 'pnpm-workspace.yaml': buildPnpmWorkspaceYaml() }) }
    )
    expect(process.exitCode).toBeUndefined()
    expect(readSite).toHaveBeenCalled()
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
    expect(out()).toMatch(
      /fonts are baked with the styles, templates, parts and patterns that use them/
    )
  })

  it('rejects unknown --only values and lists the valid ones', async () => {
    capture()
    await bakePlanCommand('local', { only: 'parts,bogus' }, { readSite, committedAt, cwd: theme() })
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/templates, parts, patterns, styles/)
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
    expect(out()).toMatch(
      /fonts are baked with the styles, templates, parts and patterns that use them/
    )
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

describe('bakeClearCommand', () => {
  // Pretty-printed, so the --verbose backup has to be put on one line.
  const STYLES_DB = JSON.stringify(
    { version: 3, isGlobalStylesUserThemeJSON: true, styles: { color: { background: '#101010' } } },
    null,
    2
  )
  const site: SiteSnapshot = {
    ...snapshot,
    globalStyles: { content: STYLES_DB, modifiedGmt: '2026-09-01T08:00:00Z' },
  }
  const siteReader = vi.fn(async () => site)
  const hashOf = (content: string) => sha256(normalise(content))
  const pending = [
    { key: 'template:single', dbHash: hashOf('single db') },
    { key: 'part:footer', dbHash: hashOf('footer db') },
    { key: 'styles', dbHash: stylesDbHash(userStyles(STYLES_DB)!) },
    { key: 'template:page', dbHash: hashOf('page db, as it was at the bake') }, // edited since
    { key: 'template:old-landing', dbHash: hashOf('old landing') }, // gone from the site
  ]
  const manifestText = (pendingClear: Array<{ key: string; dbHash: string }>) =>
    JSON.stringify(
      {
        version: 1,
        environments: { local: { items: {}, menus: {}, pendingClear, openFlags: [] } },
      },
      null,
      2
    ) + '\n'
  const clearTheme = (pendingClear = pending) =>
    theme({
      // theme.json after the styles bake: it holds the record.
      'theme.json': '{"version": 3, "styles": {"color": {"background": "#101010"}}}\n',
      '.stratawp-bake.json': manifestText(pendingClear),
    })
  const manifestOf = (cwd: string) =>
    JSON.parse(fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8'))
  const allCleared = vi.fn(
    async (_env: unknown, _slug: string, candidates: ClearCandidate[]): Promise<ClearResult> => ({
      cleared: candidates.map((c, i) => ({
        key: c.key,
        postId: 41 + i,
        action: c.type === 'wp_global_styles' ? ('reset' as const) : ('trashed' as const),
      })),
      failed: [],
    })
  )
  const deps = (cwd: string, extra = {}) => ({
    readSite: siteReader,
    runClear: allCleared,
    committedAt,
    inGit: async () => false,
    cwd,
    interactive: false,
    ...extra,
  })
  afterEach(() => {
    siteReader.mockClear()
    allCleared.mockClear()
  })

  it('--yes clears the ready items, drops them and the gone ones from the queue, and touches no other file', async () => {
    capture()
    const cwd = clearTheme()
    const before = snapshotOf(cwd)
    await bakeClearCommand('local', { yes: true }, deps(cwd))
    expect(process.exitCode).toBeUndefined()
    expect(siteReader).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'local', kind: 'local' }),
      path.basename(cwd)
    )
    expect(allCleared).toHaveBeenCalledTimes(1)
    const [env, slug, candidates] = allCleared.mock.calls[0]
    expect(env).toMatchObject({ name: 'local', kind: 'local' })
    expect(slug).toBe(path.basename(cwd))
    expect(candidates.map((c) => c.key)).toEqual(['template:single', 'part:footer', 'styles'])
    expect(manifestOf(cwd).environments.local.pendingClear).toEqual([
      { key: 'template:page', dbHash: hashOf('page db, as it was at the bake') },
    ])
    const after = snapshotOf(cwd)
    delete before['.stratawp-bake.json']
    delete after['.stratawp-bake.json']
    expect(after).toEqual(before)
    expect(out()).toContain(
      "trashed template:single (post 41) — restore with: wp eval 'wp_untrash_post( 41 ); wp_publish_post( 41 );'"
    )
    expect(out()).toContain(
      "trashed part:footer (post 42) — restore with: wp eval 'wp_untrash_post( 42 ); wp_publish_post( 42 );'"
    )
    expect(out()).toContain('reset Global Styles (post 43)')
    expect(out()).toContain('template:page: edited on the site since the bake')
    expect(out()).toContain('template:old-landing: not on the site')
    expect(out()).toContain('Commit .stratawp-bake.json.')
    expect(out()).toContain('Flush any page cache on local so visitors get the theme files.')
    // The backup of the styles record is printed only with --verbose.
    expect(out()).not.toContain('#101010')
  })

  it('--dry-run lists the items and neither clears nor writes the manifest', async () => {
    capture()
    const cwd = clearTheme()
    const before = fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')
    await bakeClearCommand('local', { dryRun: true }, deps(cwd))
    expect(allCleared).not.toHaveBeenCalled()
    expect(fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')).toBe(before)
    expect(out()).toContain('template:single')
    expect(out()).toContain('template:page: edited on the site since the bake')
    expect(out()).not.toContain('Commit .stratawp-bake.json.')
    expect(process.exitCode).toBeUndefined()
  })

  it('without a TTY and without --yes, lists the items, clears nothing and exits 1', async () => {
    capture()
    const cwd = clearTheme()
    const before = fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')
    await bakeClearCommand('local', {}, deps(cwd))
    expect(allCleared).not.toHaveBeenCalled()
    expect(fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')).toBe(before)
    expect(out()).toContain('template:single')
    expect(out()).toContain('Not cleared: run with --yes to clear without a prompt.')
    expect(process.exitCode).toBe(1)
  })

  it('asks with a TTY, and clears nothing when the answer is no', async () => {
    capture()
    const cwd = clearTheme()
    const before = fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')
    const ask = vi.fn(async (_message: string) => false)
    await bakeClearCommand('local', {}, deps(cwd, { interactive: true, ask }))
    expect(ask).toHaveBeenCalledTimes(1)
    expect(ask).toHaveBeenCalledWith(
      'Clear 3 database copies on local? Templates and parts go to the trash; Global Styles is reset.'
    )
    expect(allCleared).not.toHaveBeenCalled()
    expect(fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')).toBe(before)
    expect(out()).not.toContain('Flush any page cache')

    ask.mockResolvedValueOnce(true)
    await bakeClearCommand('local', {}, deps(cwd, { interactive: true, ask }))
    expect(allCleared).toHaveBeenCalledTimes(1)
    expect(process.exitCode).toBeUndefined()
  })

  it('mentions Global Styles in the question only when the styles reset is ready', async () => {
    capture()
    const ask = vi.fn(async (_message: string) => false)
    await bakeClearCommand('local', {}, deps(clearTheme([pending[0]]), { interactive: true, ask }))
    await bakeClearCommand('local', {}, deps(clearTheme([pending[2]]), { interactive: true, ask }))
    expect(ask.mock.calls.map((c) => c[0])).toEqual([
      'Clear 1 database copy on local? Templates and parts go to the trash.',
      'Clear 1 database copy on local? Global Styles is reset.',
    ])
  })

  it('prints "Nothing to clear." without reading the site when nothing is queued', async () => {
    capture()
    const cwd = clearTheme([])
    await bakeClearCommand('local', { yes: true }, deps(cwd))
    expect(out()).toContain('Nothing to clear.')
    expect(siteReader).not.toHaveBeenCalled()
    expect(process.exitCode).toBeUndefined()

    const bare = theme()
    await bakeClearCommand('local', { yes: true }, deps(bare))
    expect(siteReader).not.toHaveBeenCalled()
    expect(fs.existsSync(path.join(bare, '.stratawp-bake.json'))).toBe(false)
  })

  it('drops nothing and warns when none of the queued items are on the site', async () => {
    capture()
    const cwd = clearTheme([
      { key: 'template:old-landing', dbHash: hashOf('x') },
      { key: 'part:old-footer', dbHash: hashOf('y') },
    ])
    const before = fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')
    await bakeClearCommand('local', { yes: true, theme: 'wrong-theme' }, deps(cwd))
    expect(allCleared).not.toHaveBeenCalled()
    expect(fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')).toBe(before)
    expect(out()).toContain(
      'none of the queued items were found on the site for theme wrong-theme; check --theme and the environment. ' +
        'If they really are gone (an interrupted clear, or a template reset in the Site Editor), remove these keys from ' +
        'environments.local.pendingClear in .stratawp-bake.json by hand, then commit it: template:old-landing, part:old-footer'
    )
    expect(process.exitCode).toBe(1)
  })

  it('keeps a failed item queued, reports it, and exits 1', async () => {
    capture()
    const cwd = clearTheme()
    const someFail = vi.fn(async (): Promise<ClearResult> => ({
      cleared: [{ key: 'template:single', postId: 41, action: 'trashed' }],
      failed: [
        { key: 'part:footer', reason: 'edited on the site since the check' },
        { key: 'styles', reason: 'other theme' },
      ],
    }))
    await bakeClearCommand('local', { yes: true }, deps(cwd, { runClear: someFail }))
    expect(process.exitCode).toBe(1)
    expect(out()).toContain('failed part:footer: edited on the site since the check')
    expect(
      manifestOf(cwd).environments.local.pendingClear.map((e: { key: string }) => e.key)
    ).toEqual(['part:footer', 'styles', 'template:page'])
  })

  it('leaves the manifest alone and exits 1 when the clear itself fails', async () => {
    capture()
    const cwd = clearTheme()
    const before = fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')
    const broken = vi.fn(async () => {
      throw new BakeError('Could not clear environment "local": boom')
    })
    await bakeClearCommand('local', { yes: true }, deps(cwd, { runClear: broken }))
    expect(process.exitCode).toBe(1)
    expect(out()).toContain('Could not clear environment "local": boom')
    expect(fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')).toBe(before)
  })

  it('prints what it cleared even when the manifest cannot be written, lists the keys, and exits 1', async () => {
    capture()
    const cwd = clearTheme()
    const before = fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')
    const writeManifest = vi.fn(async () => {
      throw new Error('EACCES: permission denied')
    })
    await bakeClearCommand('local', { yes: true, verbose: true }, deps(cwd, { writeManifest }))
    expect(writeManifest).toHaveBeenCalledTimes(1)
    expect(process.exitCode).toBe(1)
    expect(out()).toContain(
      "trashed template:single (post 41) — restore with: wp eval 'wp_untrash_post( 41 ); wp_publish_post( 41 );'"
    )
    expect(out()).toContain('reset Global Styles (post 43)')
    expect(out()).toContain('previous Global Styles content (post 43): ')
    expect(out()).toContain(
      'The clear ran, but .stratawp-bake.json could not be updated (EACCES: permission denied). ' +
        'Remove these keys from environments.local.pendingClear by hand, then commit it: ' +
        'template:single, part:footer, styles, template:old-landing'
    )
    expect(out()).not.toContain('Commit .stratawp-bake.json.')
    // The results come before the error.
    expect(out().indexOf('trashed template:single')).toBeLessThan(out().indexOf('The clear ran'))
    expect(fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')).toBe(before)
  })

  it('--verbose prints the reset styles record on one line', async () => {
    capture()
    const cwd = clearTheme()
    await bakeClearCommand('local', { yes: true, verbose: true }, deps(cwd))
    const line = logged.find((l) => l.includes('#101010'))
    expect(line).toBe(
      `previous Global Styles content (post 43): ${JSON.stringify(JSON.parse(STYLES_DB))}`
    )
  })

  it('refuses to run outside a theme directory', async () => {
    capture()
    const cwd = theme({ 'style.css': '/* nope */' })
    await bakeClearCommand('local', { yes: true }, deps(cwd))
    expect(process.exitCode).toBe(1)
    expect(out()).toMatch(/theme directory/)
    expect(siteReader).not.toHaveBeenCalled()
  })

  it('clearBaked returns the counts', async () => {
    capture()
    const cwd = clearTheme()
    const result = await clearBaked(
      { environment: 'local', themeDir: cwd, confirm: 'yes' },
      deps(cwd)
    )
    expect(result).toMatchObject({ cleared: 3, skipped: 2, failed: 0 })
  })
})

describe('a database copy that is in step with the file', () => {
  const PAGE =
    '<!-- wp:template-part {"slug":"header","theme":"example-theme"} /-->\n<!-- wp:post-content /-->'
  const edited: SiteSnapshot = {
    ...snapshot,
    templates: [item('wp_template', 'page', PAGE, T)],
    globalStyles: null,
  }
  const cleared: SiteSnapshot = { ...edited, templates: [] }
  const NOTE = 'the site uses its own copy of these, so later edits to the files will not show'
  const clear = vi.fn(
    async (_env: unknown, _slug: string, candidates: ClearCandidate[]): Promise<ClearResult> => ({
      cleared: candidates.map((c) => ({
        key: c.key,
        postId: 41,
        action: c.type === 'wp_global_styles' ? ('reset' as const) : ('trashed' as const),
      })),
      failed: [],
    })
  )
  const site = (cwd: string, first: SiteSnapshot) => {
    const state = { now: first }
    const deps = {
      readSite: async () => state.now,
      runClear: clear,
      committedAt,
      cwd,
      interactive: false,
      now: () => '2026-12-13T00:00:00.000Z',
    }
    return { state, deps }
  }
  const queue = (cwd: string): Array<{ key: string }> =>
    JSON.parse(fs.readFileSync(path.join(cwd, '.stratawp-bake.json'), 'utf8')).environments.local
      .pendingClear
  const plan = async (deps: Parameters<typeof bakePlanCommand>[2]) => {
    logged = []
    await bakePlanCommand('local', {}, deps)
    return out()
  }
  const safe = { acceptSuggested: true, yesToSafe: true }

  afterEach(() => clear.mockClear())

  it('is named by the plan, and can be cleared again after the same edit is made twice', async () => {
    capture()
    const cwd = gitTheme()
    const { state, deps } = site(cwd, edited)
    await bakeCommand('local', safe, deps)
    expect(await plan(deps)).toContain('templates/page.html  → queued for clearing')
    await bakeClearCommand('local', { yes: true }, deps)
    state.now = cleared
    expect(await plan(deps)).not.toContain(NOTE)

    state.now = edited
    const again = await plan(deps)
    expect(again).toContain('Drift: 0 item(s)')
    expect(again).toContain(NOTE)
    expect(again).toContain('Once the site has these files, run stratawp bake:clear local.')
    expect(again).toContain(
      'templates/page.html  → run stratawp bake local to queue it for clearing'
    )

    const file = fs.readFileSync(path.join(cwd, 'templates/page.html'), 'utf8')
    await bakeCommand('local', safe, deps)
    expect(queue(cwd).map((e) => e.key)).toEqual(['template:page'])
    expect(fs.readFileSync(path.join(cwd, 'templates/page.html'), 'utf8')).toBe(file)
    await bakeClearCommand('local', { yes: true }, deps)
    expect(clear).toHaveBeenCalledTimes(2)
    expect(queue(cwd)).toEqual([])
    expect(process.exitCode).toBeUndefined()
  })

  it('is offered for clearing with a prompt, and left alone on a no', async () => {
    capture()
    const cwd = gitTheme()
    const same = {
      ...edited,
      templates: [item('wp_template', 'page', 'page file', T)],
    }
    const { deps } = site(cwd, same)
    const ask = vi.fn(async () => false)
    await bakeCommand('local', {}, { ...deps, interactive: true, ask })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(fs.existsSync(path.join(cwd, '.stratawp-bake.json'))).toBe(false)
    expect(process.exitCode).toBeUndefined()

    await bakeCommand('local', {}, { ...deps, interactive: true, ask: async () => true })
    expect(queue(cwd).map((e) => e.key)).toEqual(['template:page'])
    await bakeCommand('local', {}, { ...deps, interactive: true, ask })
    expect(ask).toHaveBeenCalledTimes(1) // queued already
  })

  it('changes nothing without a TTY or --yes-to-safe, and is not an error', async () => {
    capture()
    const cwd = gitTheme()
    const same = { ...edited, templates: [item('wp_template', 'page', 'page file', T)] }
    await bakeCommand('local', {}, site(cwd, same).deps)
    expect(out()).toContain('Nothing to bake.')
    expect(process.exitCode).toBeUndefined()
    expect(fs.existsSync(path.join(cwd, '.stratawp-bake.json'))).toBe(false)
  })

  it('covers Global Styles that theme.json already holds', async () => {
    capture()
    const cwd = gitTheme()
    fs.writeFileSync(
      path.join(cwd, 'theme.json'),
      '{"version": 3, "styles": {"color": {"background": "#101010"}}}\n'
    )
    const { deps } = site(cwd, {
      ...cleared,
      globalStyles: {
        content:
          '{"version":3,"isGlobalStylesUserThemeJSON":true,"styles":{"color":{"background":"#101010"}}}',
        modifiedGmt: T,
      },
    })
    expect(await plan(deps)).toContain('theme.json  → run stratawp bake local')
    await bakeCommand('local', safe, deps)
    expect(queue(cwd).map((e) => e.key)).toEqual(['styles'])
    await bakeClearCommand('local', { yes: true }, deps)
    expect(clear.mock.calls[0][2].map((c) => c.key)).toEqual(['styles'])
    expect(queue(cwd)).toEqual([])
  })

  it('leaves synced patterns out: they do not override the theme pattern file', async () => {
    capture()
    const cwd = gitTheme()
    const { deps } = site(cwd, { ...cleared, syncedPatterns: [SAMPLE_PATTERN] })
    await bakeCommand('local', safe, deps)
    const text = await plan(deps)
    expect(text).toContain('1 in step')
    expect(text).not.toContain(NOTE)
  })

  it('is a conflict, not in step, when it came back after the file was kept', async () => {
    capture()
    const cwd = gitTheme()
    const { state, deps } = site(cwd, edited)
    const kept = {
      version: 1,
      environments: {
        local: {
          items: {
            'template:page': {
              dbHash: sha256(normalise(PAGE)),
              fileHash: sha256(normalise('page file')),
              bakedAt: T,
              resolution: 'clear',
            },
          },
          menus: {},
          pendingClear: [{ key: 'template:page', dbHash: sha256(normalise(PAGE)) }],
          openFlags: [],
        },
      },
    }
    fs.writeFileSync(path.join(cwd, '.stratawp-bake.json'), JSON.stringify(kept))
    expect(await plan(deps)).toContain('Drift: 0 item(s)')
    await bakeClearCommand('local', { yes: true }, deps)
    state.now = edited
    const text = await plan(deps)
    expect(text).toMatch(
      /templates\/page\.html +database copy is back since it was cleared +→ CONFLICT/
    )
    expect(text).toContain('Drift: 1 item(s)')
  })
})
