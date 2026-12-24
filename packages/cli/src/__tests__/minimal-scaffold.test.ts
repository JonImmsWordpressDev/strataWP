import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawnSync } from 'child_process'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { checkCore, type DoctorEnv } from '../doctor/checks'

// Scaffolds a minimal theme with the built CLI and runs the commands on it that
// used to fail there because the theme has no StrataWP core.
const packageDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const cli = path.join(packageDir, 'dist', 'index.js')
const create = path.join(packageDir, 'dist', 'create.js')

// Starting the built CLI loads the whole bundle, and the review and bundle commands then read the
// theme: under a second on an idle laptop, over 5 s in a busy container that shares the machine's
// files.
const SPAWN_TIMEOUT = 30_000

describe('minimal theme (built CLI)', { timeout: SPAWN_TIMEOUT }, () => {
  let root: string
  let theme: string

  const run = (script: string, args: string[], cwd: string) => {
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, HOME: root },
    })
    return { code: result.status, output: result.stdout + result.stderr }
  }
  const header = (file: string, name: string) =>
    new RegExp(`^${name}: (.*)$`, 'm').exec(fs.readFileSync(file, 'utf8'))?.[1]

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-minimal-'))
    const args = ['my-theme', '--template', 'minimal', '--yes', '--skip-install']
    expect(run(create, args, root)).toMatchObject({ code: 0 })
    theme = path.join(root, 'my-theme')
    await fs.outputJson(path.join(theme, 'dist/.vite/manifest.json'), {})
  }, SPAWN_TIMEOUT)

  afterAll(() => fs.remove(root))

  it('leaves only the missing screenshot for the theme review to report', () => {
    const { output } = run(cli, ['theme:review'], theme)
    const findings = output.split('\n').filter((line) => /^(error|warning) /.test(line))
    expect(findings).toEqual([expect.stringContaining('screenshot.png is missing')])
  })

  it('declares the same WordPress and PHP versions as the basic template', () => {
    const basic = path.join(packageDir, 'templates/basic-theme/style.css')
    for (const name of ['Requires at least', 'Tested up to', 'Requires PHP']) {
      const expected = header(basic, name)
      expect(expected).toBeTruthy()
      expect(header(path.join(theme, 'style.css'), name)).toBe(expected)
      expect(header(path.join(theme, 'readme.txt'), name)).toBe(expected)
    }
  })

  it('does not fail doctor for a core the theme does not use', async () => {
    expect(await checkCore({ themeDir: theme } as DoctorEnv)).toMatchObject({
      status: 'pass',
      message: 'not used by this theme',
    })
  })

  it('bundles without core', () => {
    const { code, output } = run(cli, ['bundle', '--no-build'], theme)
    expect(output).not.toContain('is missing')
    expect(code).toBe(0)
    const bundled = path.join(theme, 'bundle/my-theme')
    expect(fs.existsSync(path.join(bundled, 'functions.php'))).toBe(true)
    expect(fs.existsSync(path.join(bundled, 'inc/vite-assets.php'))).toBe(true)
    expect(fs.existsSync(path.join(bundled, 'vendor'))).toBe(false)
  })

  it('still refuses to bundle a theme that uses core and has none', async () => {
    const copy = path.join(root, 'uses-core')
    await fs.copy(theme, copy)
    await fs.appendFile(path.join(copy, 'functions.php'), '\nuse StrataWP\\Theme;\n')
    const { code, output } = run(cli, ['bundle', '--no-build'], copy)
    expect(code).toBe(1)
    expect(output).toContain('vendor/stratawp/core/ is missing')
  })
})
