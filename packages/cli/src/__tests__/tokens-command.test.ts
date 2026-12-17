import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { tokensCommand } from '../commands/tokens.js'

const basicTheme = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../examples/basic-theme'
)

const THEME_JSON =
  '{\n  "version": 3,\n  "settings": {\n    "color": {\n      "palette": []\n    }\n  }\n}\n'

let theme: string
let out: string

beforeEach(() => {
  theme = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-tokens-command-'))
  fs.writeFileSync(path.join(theme, 'theme.json'), THEME_JSON)
  out = ''
  const capture = (...args: unknown[]) => {
    out += args.join(' ') + '\n'
  }
  vi.spyOn(console, 'log').mockImplementation(capture)
  vi.spyOn(console, 'warn').mockImplementation(capture)
  vi.spyOn(console, 'error').mockImplementation(capture)
})

afterEach(() => {
  process.exitCode = undefined
  vi.restoreAllMocks()
  fs.rmSync(theme, { recursive: true, force: true })
})

function tokens(data: unknown, name = 'color.json') {
  fs.mkdirSync(path.join(theme, 'tokens'), { recursive: true })
  fs.writeFileSync(
    path.join(theme, 'tokens', name),
    typeof data === 'string' ? data : JSON.stringify(data)
  )
}

const colors = (gray = '#333333') => ({
  color: {
    $type: 'color',
    $extensions: { 'org.wordpress': { contrastPairs: [['gray', 'base']] } },
    base: { $value: '#ffffff' },
    gray: { $value: gray },
  },
})

const readThemeJson = () => fs.readFileSync(path.join(theme, 'theme.json'), 'utf8')

describe('stratawp tokens', () => {
  it('fails without a token folder', async () => {
    await tokensCommand({}, { cwd: theme })
    expect(process.exitCode).toBe(1)
    expect(out).toContain('No tokens/ folder')
  })

  it('writes theme.json and dist/tokens.css', async () => {
    tokens(colors())
    await tokensCommand({}, { cwd: theme })
    expect(process.exitCode).toBeUndefined()
    expect(out).toContain('updated settings.color.palette')
    expect(out).toContain('Wrote theme.json, dist/tokens.css')
    expect(JSON.parse(readThemeJson()).settings.color.palette).toHaveLength(2)
    expect(fs.readFileSync(path.join(theme, 'dist/tokens.css'), 'utf8')).toContain(
      '--wp--preset--color--gray: #333333;'
    )
  })

  it('--no-css and --css <file> choose the CSS output', async () => {
    tokens(colors())
    await tokensCommand({ css: false }, { cwd: theme })
    expect(fs.existsSync(path.join(theme, 'dist'))).toBe(false)
    await tokensCommand({ css: 'assets/tokens.css' }, { cwd: theme })
    expect(fs.existsSync(path.join(theme, 'assets/tokens.css'))).toBe(true)
  })

  it('--check exits 1 when theme.json is out of date, and writes nothing', async () => {
    tokens(colors())
    await tokensCommand({ check: true }, { cwd: theme })
    expect(process.exitCode).toBe(1)
    expect(out).toContain('theme.json is out of date with tokens/')
    expect(readThemeJson()).toBe(THEME_JSON)
  })

  it('prints contrast warnings, and --strict turns them into a failure', async () => {
    tokens(colors('#aaaaaa'))
    await tokensCommand({}, { cwd: theme, env: {} })
    expect(out).toContain('contrast "gray" on "base" is 2.32:1, below WCAG AA 4.5:1 for text')
    expect(process.exitCode).toBeUndefined()
    await tokensCommand({ strict: true }, { cwd: theme, env: {} })
    expect(process.exitCode).toBe(1)
  })

  it('fails on contrast below AA in CI, unless STRATAWP_CONTRAST=warn', async () => {
    tokens(colors('#aaaaaa'))
    await tokensCommand({}, { cwd: theme, env: { CI: 'true', STRATAWP_CONTRAST: 'warn' } })
    expect(process.exitCode).toBeUndefined()
    await tokensCommand({}, { cwd: theme, env: { CI: 'true' } })
    expect(process.exitCode).toBe(1)
    expect(out).toContain('set STRATAWP_CONTRAST=warn')
  })

  it('passes in CI when every pair meets AA', async () => {
    tokens(colors())
    await tokensCommand({}, { cwd: theme, env: { CI: 'true' } })
    expect(process.exitCode).toBeUndefined()
  })

  it('stops on token errors without writing', async () => {
    tokens('{ "color": ')
    await tokensCommand({}, { cwd: theme })
    expect(process.exitCode).toBe(1)
    expect(out).toContain('tokens/color.json: not valid JSON')
    expect(out).toContain('Nothing written')
    expect(readThemeJson()).toBe(THEME_JSON)
  })

  it('reports the basic example theme as up to date', async () => {
    // In CI mode, so the example also proves it passes the contrast gate.
    await tokensCommand({ check: true }, { cwd: basicTheme, env: { CI: 'true' } })
    expect(process.exitCode).toBeUndefined()
    expect(out).toContain('theme.json matches tokens/ (3 files).')
  })
})
