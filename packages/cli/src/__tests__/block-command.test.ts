import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { blockCommand } from '../commands/block'

let cwd: string
let previous: string

beforeEach(() => {
  previous = process.cwd()
  cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'block-cmd-'))
  fs.writeJsonSync(path.join(cwd, 'package.json'), { name: 'acme' })
  process.chdir(cwd)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  process.chdir(previous)
  fs.removeSync(cwd)
  vi.restoreAllMocks()
  process.exitCode = undefined
})

describe('blockCommand', () => {
  it('creates a block in src/blocks/<slug>', async () => {
    await blockCommand('hero', { category: 'common' })
    expect(process.exitCode).toBeUndefined()
    expect(fs.existsSync(path.join(cwd, 'src/blocks/hero/block.json'))).toBe(true)
  })

  it('refuses to overwrite an existing block and writes nothing', async () => {
    const edit = path.join(cwd, 'src/blocks/hero/edit.tsx')
    fs.outputFileSync(edit, '// my real edit component\n')
    await blockCommand('hero', { category: 'common' })
    expect(process.exitCode).toBe(1)
    expect(fs.readFileSync(edit, 'utf8')).toBe('// my real edit component\n')
    expect(fs.existsSync(path.join(cwd, 'src/blocks/hero/block.json'))).toBe(false)
  })

  it('replaces an existing block with --force', async () => {
    const edit = path.join(cwd, 'src/blocks/hero/edit.tsx')
    fs.outputFileSync(edit, '// my real edit component\n')
    await blockCommand('hero', { category: 'common', force: true })
    expect(process.exitCode).toBeUndefined()
    expect(fs.readFileSync(edit, 'utf8')).not.toBe('// my real edit component\n')
  })
})

describe('block names and namespace', () => {
  const blockName = (slug: string) =>
    fs.readJsonSync(path.join(cwd, 'src/blocks', slug, 'block.json')).name

  it("uses the theme's Text Domain as the namespace", async () => {
    fs.writeFileSync(
      path.join(cwd, 'style.css'),
      '/*\nTheme Name: Acme\nText Domain: acme-theme\n*/'
    )
    await blockCommand('promo', { category: 'common' })
    expect(blockName('promo')).toBe('acme-theme/promo')
  })

  it('drops an npm scope from the package name', async () => {
    fs.writeJsonSync(path.join(cwd, 'package.json'), { name: '@acme/Shop_Theme' })
    await blockCommand('promo', { category: 'common' })
    expect(blockName('promo')).toBe('shop-theme/promo')
  })

  it('refuses a name WordPress would skip, and writes nothing', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
    await blockCommand('2 Column!', { category: 'common' })
    expect(exit).toHaveBeenCalledWith(1)
    expect(fs.existsSync(path.join(cwd, 'src/blocks'))).toBe(false)
  })
})
