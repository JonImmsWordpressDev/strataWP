import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'child_process'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { BakeError } from '../errors'
import { applyWrites, STAGING_DIR, themeFilePath, uncommittedFiles, type FsOps } from '../write'

const dirs: string[] = []
const tmp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bake-write-')))
  dirs.push(d)
  return d
}
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))

const git = (cwd: string, args: string[]) =>
  execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd, stdio: 'pipe' })
const initRepo = (dir: string) => {
  git(dir, ['init', '-q'])
  git(dir, ['config', 'user.email', 'a@example.com'])
  git(dir, ['config', 'user.name', 'A'])
}

describe('themeFilePath', () => {
  it('maps slugs to theme paths and refuses anything that could escape', () => {
    expect(themeFilePath('part', 'sidebar')).toBe('parts/sidebar.html')
    expect(themeFilePath('template', 'single-post_2')).toBe('templates/single-post_2.html')
    for (const bad of ['../functions', 'a/b', '', '.hidden', 'a\\b', '..']) {
      expect(() => themeFilePath('part', bad)).toThrow(BakeError)
    }
  })
})

describe('uncommittedFiles', () => {
  it('lists modified and untracked target paths', async () => {
    const dir = tmp()
    initRepo(dir)
    fs.mkdirSync(path.join(dir, 'parts'))
    fs.writeFileSync(path.join(dir, 'parts/a.html'), 'one')
    fs.writeFileSync(path.join(dir, 'parts/b.html'), 'one')
    git(dir, ['add', '.'])
    git(dir, ['commit', '-q', '-m', 'x'])
    fs.writeFileSync(path.join(dir, 'parts/a.html'), 'two')
    fs.mkdirSync(path.join(dir, 'templates'))
    fs.writeFileSync(path.join(dir, 'templates/new.html'), 'n')
    const out = await uncommittedFiles(dir, [
      'parts/a.html',
      'parts/b.html',
      'templates/new.html',
      'templates/none.html',
    ])
    expect(out).toEqual(['parts/a.html', 'templates/new.html'])
  })

  it('reports paths relative to the theme folder when it is a subfolder of the repo', async () => {
    const repo = tmp()
    initRepo(repo)
    const theme = path.join(repo, 'wp-content/themes/t')
    fs.mkdirSync(path.join(theme, 'parts'), { recursive: true })
    fs.writeFileSync(path.join(theme, 'parts/a.html'), 'one')
    git(repo, ['add', '.'])
    git(repo, ['commit', '-q', '-m', 'x'])
    fs.writeFileSync(path.join(theme, 'parts/a.html'), 'two')
    fs.writeFileSync(path.join(theme, 'parts/b.html'), 'new')
    expect(await uncommittedFiles(theme, ['parts/a.html', 'parts/b.html'])).toEqual([
      'parts/a.html',
      'parts/b.html',
    ])
  })

  it('throws a BakeError mentioning --force when git fails (corrupt index)', async () => {
    const dir = tmp()
    initRepo(dir)
    fs.writeFileSync(path.join(dir, 'a.html'), 'x')
    git(dir, ['add', '.'])
    git(dir, ['commit', '-q', '-m', 'x'])
    fs.writeFileSync(path.join(dir, '.git/index'), 'garbage')
    await expect(uncommittedFiles(dir, ['a.html'])).rejects.toThrow(/--force/)
  })

  it('returns [] outside git', async () => {
    const dir = tmp()
    fs.writeFileSync(path.join(dir, 'a.html'), 'x')
    expect(await uncommittedFiles(dir, ['a.html'])).toEqual([])
  })
})

describe('applyWrites', () => {
  const real: FsOps = { rename: fs.rename, copyFile: fs.copyFile, writeFile: fs.writeFile }
  const setup = () => {
    const dir = tmp()
    fs.mkdirSync(path.join(dir, 'templates'))
    fs.writeFileSync(path.join(dir, 'templates/index.html'), 'old-index')
    fs.writeFileSync(path.join(dir, 'templates/page.html'), 'old-page')
    fs.writeFileSync(path.join(dir, 'bake.json'), 'old-manifest')
    return dir
  }
  const writes = () => [
    { relPath: 'templates/index.html', content: 'new-index' },
    { relPath: 'parts/sidebar.html', content: 'side' },
    { relPath: 'templates/page.html', content: 'new-page' },
    { relPath: 'bake.json', content: 'new-manifest' },
  ]
  const read = (dir: string, f: string) => fs.readFileSync(path.join(dir, f), 'utf8')
  const expectUntouched = (dir: string) => {
    expect(read(dir, 'templates/index.html')).toBe('old-index')
    expect(read(dir, 'templates/page.html')).toBe('old-page')
    expect(read(dir, 'bake.json')).toBe('old-manifest')
    expect(fs.existsSync(path.join(dir, 'parts'))).toBe(false)
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(false)
  }

  it('writes every file and leaves no staging folder', async () => {
    const dir = setup()
    await applyWrites(dir, writes())
    expect(read(dir, 'templates/index.html')).toBe('new-index')
    expect(read(dir, 'parts/sidebar.html')).toBe('side')
    expect(read(dir, 'templates/page.html')).toBe('new-page')
    expect(read(dir, 'bake.json')).toBe('new-manifest')
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(false)
  })

  const failOn = (op: 'writeFile' | 'copyFile' | 'rename', nth: number): FsOps => {
    let n = 0
    const wrap = <T extends (...a: never[]) => unknown>(fn: T, name: string) =>
      (async (...a: unknown[]) => {
        if (name === op && ++n === nth) throw new Error('disk full')
        return (fn as unknown as (...x: unknown[]) => unknown)(...a)
      }) as unknown as T
    return {
      rename: wrap(real.rename, 'rename'),
      copyFile: wrap(real.copyFile, 'copyFile'),
      writeFile: wrap(real.writeFile, 'writeFile'),
    }
  }

  it.each([
    ['the staging write', 'writeFile', 3],
    ['the backup copy', 'copyFile', 2],
    ['the first rename', 'rename', 1],
    ['the last (manifest) rename', 'rename', 4],
  ] as const)('leaves the theme unchanged when %s fails', async (_label, op, nth) => {
    const dir = setup()
    await expect(applyWrites(dir, writes(), failOn(op, nth))).rejects.toThrow(/left unchanged/)
    expectUntouched(dir)
  })

  it('keeps the staging backups and names them when the rollback fails', async () => {
    const dir = setup()
    let n = 0
    const ops: FsOps = {
      ...real,
      rename: (async (from: string, to: string) => {
        if (String(from).includes('backup')) throw new Error('restore denied')
        if (++n === 3) throw new Error('disk full')
        return fs.rename(from, to)
      }) as typeof fs.rename,
    }
    const err = await applyWrites(dir, writes(), ops).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toMatch(/rollback was incomplete/)
    expect(err.message).toMatch(/templates\/index\.html/)
    expect(read(dir, `${STAGING_DIR}/backup/templates/index.html`)).toBe('old-index')
  })

  it('refuses a path outside the theme before writing anything', async () => {
    const dir = setup()
    await expect(
      applyWrites(dir, [
        { relPath: 'templates/index.html', content: 'x' },
        { relPath: '../outside.html', content: 'x' },
      ])
    ).rejects.toThrow(BakeError)
    expect(read(dir, 'templates/index.html')).toBe('old-index')
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(false)
    expect(fs.existsSync(path.join(dir, '..', 'outside.html'))).toBe(false)
  })

  it('refuses a staging-folder target whatever its case', async () => {
    const dir = setup()
    await expect(
      applyWrites(dir, [{ relPath: '.STRATAWP-bake-staging/x', content: 'x' }])
    ).rejects.toThrow(/staging/)
  })

  it('refuses to start when a staging folder is left over, and keeps it', async () => {
    const dir = setup()
    fs.mkdirSync(path.join(dir, STAGING_DIR))
    await expect(
      applyWrites(dir, [{ relPath: 'templates/index.html', content: 'x' }])
    ).rejects.toThrow(/backup\/ folder may hold/)
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(true)
    expect(read(dir, 'templates/index.html')).toBe('old-index')
  })

  it('refuses a symlinked folder, a symlinked target, and allows a symlinked theme root', async () => {
    const dir = setup()
    const outside = tmp()
    fs.symlinkSync(outside, path.join(dir, 'parts'))
    await expect(applyWrites(dir, [{ relPath: 'parts/a.html', content: 'x' }])).rejects.toThrow(
      /symlink/
    )
    expect(fs.readdirSync(outside)).toEqual([])
    fs.removeSync(path.join(dir, 'parts'))

    fs.writeFileSync(path.join(outside, 'target.html'), 'keep')
    fs.symlinkSync(path.join(outside, 'target.html'), path.join(dir, 'templates/link.html'))
    await expect(
      applyWrites(dir, [{ relPath: 'templates/link.html', content: 'x' }])
    ).rejects.toThrow(/symlink/)
    expect(read(outside, 'target.html')).toBe('keep')

    const linkRoot = path.join(tmp(), 'theme-link')
    fs.symlinkSync(dir, linkRoot)
    await applyWrites(linkRoot, [{ relPath: 'parts/new.html', content: 'ok' }])
    expect(read(dir, 'parts/new.html')).toBe('ok')
  })

  it('writes a Buffer as raw bytes and a string as UTF-8', async () => {
    const dir = setup()
    const bytes = Buffer.from([0, 255, 10, 13])
    await applyWrites(dir, [
      { relPath: 'assets/fonts/a.woff2', content: bytes },
      { relPath: 'parts/u.html', content: 'caf\u00e9' },
    ])
    expect(fs.readFileSync(path.join(dir, 'assets/fonts/a.woff2')).equals(bytes)).toBe(true)
    expect(
      fs.readFileSync(path.join(dir, 'parts/u.html')).equals(Buffer.from('caf\u00e9', 'utf8'))
    ).toBe(true)
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(false)
  })

  it('restores a pre-existing font byte-identical and removes created folders on rollback', async () => {
    const dir = setup()
    const old = Buffer.from([1, 0, 255, 128, 13, 10])
    fs.mkdirSync(path.join(dir, 'assets/fonts'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'assets/fonts/a.woff2'), old)
    await expect(
      applyWrites(
        dir,
        [
          { relPath: 'assets/fonts/a.woff2', content: Buffer.from([9, 9, 9]) },
          { relPath: 'assets/more/b.woff2', content: Buffer.from([8]) },
          { relPath: 'bake.json', content: 'new-manifest' },
        ],
        failOn('rename', 3)
      )
    ).rejects.toThrow(/left unchanged/)
    expect(fs.readFileSync(path.join(dir, 'assets/fonts/a.woff2')).equals(old)).toBe(true)
    expect(fs.existsSync(path.join(dir, 'assets/more'))).toBe(false)
    expect(read(dir, 'bake.json')).toBe('old-manifest')
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(false)
  })

  it('refuses a symlinked assets or assets/fonts folder', async () => {
    const dir = setup()
    const outside = tmp()
    const font = [{ relPath: 'assets/fonts/a.woff2', content: Buffer.from([1]) }]
    fs.mkdirSync(path.join(dir, 'assets'))
    fs.symlinkSync(outside, path.join(dir, 'assets/fonts'))
    await expect(applyWrites(dir, font)).rejects.toThrow(/symlink/)
    fs.removeSync(path.join(dir, 'assets'))
    fs.symlinkSync(outside, path.join(dir, 'assets'))
    await expect(applyWrites(dir, font)).rejects.toThrow(/symlink/)
    // A link that points back inside the theme is refused too.
    fs.removeSync(path.join(dir, 'assets'))
    fs.mkdirSync(path.join(dir, 'real'))
    fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'assets'))
    await expect(applyWrites(dir, font)).rejects.toThrow(/symlink/)
    expect(fs.readdirSync(outside)).toEqual([])
    expect(fs.readdirSync(path.join(dir, 'real'))).toEqual([])
  })
})
