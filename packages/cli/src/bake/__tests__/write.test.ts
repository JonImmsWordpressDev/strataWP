import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'child_process'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { BakeError } from '../errors'
import { applyWrites, STAGING_DIR, themeFilePath, uncommittedFiles } from '../write'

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

  it('returns [] outside git', async () => {
    const dir = tmp()
    fs.writeFileSync(path.join(dir, 'a.html'), 'x')
    expect(await uncommittedFiles(dir, ['a.html'])).toEqual([])
  })
})

describe('applyWrites', () => {
  const setup = () => {
    const dir = tmp()
    fs.mkdirSync(path.join(dir, 'templates'))
    fs.writeFileSync(path.join(dir, 'templates/index.html'), 'old-index')
    fs.writeFileSync(path.join(dir, 'templates/page.html'), 'old-page')
    return dir
  }

  it('writes every file and leaves no staging folder', async () => {
    const dir = setup()
    await applyWrites(dir, [
      { relPath: 'templates/index.html', content: 'new-index' },
      { relPath: 'parts/sidebar.html', content: 'side' },
      { relPath: 'bake.json', content: '{}' },
    ])
    expect(fs.readFileSync(path.join(dir, 'templates/index.html'), 'utf8')).toBe('new-index')
    expect(fs.readFileSync(path.join(dir, 'parts/sidebar.html'), 'utf8')).toBe('side')
    expect(fs.readFileSync(path.join(dir, 'bake.json'), 'utf8')).toBe('{}')
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(false)
  })

  it('rolls back everything, including created folders, when a rename fails', async () => {
    const dir = setup()
    let calls = 0
    const rename = (async (from: string, to: string) => {
      if (++calls === 3) throw new Error('disk full')
      return fs.rename(from, to)
    }) as typeof fs.rename
    await expect(
      applyWrites(
        dir,
        [
          { relPath: 'templates/index.html', content: 'new-index' },
          { relPath: 'parts/sidebar.html', content: 'side' },
          { relPath: 'templates/page.html', content: 'new-page' },
        ],
        { rename }
      )
    ).rejects.toThrow(/left unchanged/)
    expect(fs.readFileSync(path.join(dir, 'templates/index.html'), 'utf8')).toBe('old-index')
    expect(fs.readFileSync(path.join(dir, 'templates/page.html'), 'utf8')).toBe('old-page')
    expect(fs.existsSync(path.join(dir, 'parts'))).toBe(false)
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(false)
  })

  it('refuses a path outside the theme before writing anything', async () => {
    const dir = setup()
    await expect(
      applyWrites(dir, [
        { relPath: 'templates/index.html', content: 'x' },
        { relPath: '../outside.html', content: 'x' },
      ])
    ).rejects.toThrow(BakeError)
    expect(fs.readFileSync(path.join(dir, 'templates/index.html'), 'utf8')).toBe('old-index')
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(false)
    expect(fs.existsSync(path.join(dir, '..', 'outside.html'))).toBe(false)
  })

  it('refuses to start when a staging folder is left over, and keeps it', async () => {
    const dir = setup()
    fs.mkdirSync(path.join(dir, STAGING_DIR))
    await expect(
      applyWrites(dir, [{ relPath: 'templates/index.html', content: 'x' }])
    ).rejects.toThrow(/already exists/)
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(true)
    expect(fs.readFileSync(path.join(dir, 'templates/index.html'), 'utf8')).toBe('old-index')
  })

  it('reports both errors when the rollback also fails', async () => {
    const dir = setup()
    const rename = (async () => {
      throw new Error('disk full')
    }) as unknown as typeof fs.rename
    // Make the restore impossible: a directory where the backup copy must land.
    const origCopy = fs.copyFile
    let n = 0
    ;(fs as unknown as { copyFile: unknown }).copyFile = async (...a: unknown[]) => {
      if (++n === 2) throw new Error('restore denied')
      return (origCopy as (...x: unknown[]) => unknown)(...a)
    }
    try {
      await expect(
        applyWrites(dir, [{ relPath: 'templates/index.html', content: 'x' }], { rename })
      ).rejects.toThrow(/disk full[\s\S]*restore denied/)
    } finally {
      ;(fs as unknown as { copyFile: unknown }).copyFile = origCopy
    }
    expect(fs.existsSync(path.join(dir, STAGING_DIR))).toBe(false)
  })
})
