import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'fs/promises'
import { realpathSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { compileWpScript } from '../compile-wp-script'
import { renderAssetPhp, renderModuleAssetPhp } from '../wp-scripts'

const ENTRY = `import { registerBlockType } from '@wordpress/blocks'
import { useBlockProps } from '@wordpress/block-editor'
import '../style.css'
registerBlockType('t/x', { edit: () => <div {...useBlockProps()}>x</div>, save: () => null })
`

describe('compileWpScript', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(realpathSync(tmpdir()), 'stratawp-compile-'))
    await mkdir(join(root, 'src'), { recursive: true })
    await writeFile(join(root, 'src/entry.tsx'), ENTRY)
    await writeFile(join(root, 'style.css'), '.x { color: red; }\n')
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  async function compile(outName = 'out/index.js') {
    const outFile = join(root, outName)
    const result = await compileWpScript({ root, entry: join(root, 'src/entry.tsx'), outFile })
    const js = await readFile(outFile, 'utf-8')
    const asset = await readFile(outFile.replace(/\.js$/, '.asset.php'), 'utf-8')
    return { result, js, asset }
  }

  it('emits a classic script that reads wp globals', async () => {
    const { js } = await compile()
    expect(js).toContain('wp.blocks')
    expect(js).toContain('wp.blockEditor')
    expect(js).not.toMatch(/^\s*import\s/m)
    expect(js).not.toContain('export')
  })

  it('returns the project source files the script was built from', async () => {
    const { result } = await compile()
    expect(result.inputs).toContain(join(root, 'src/entry.tsx'))
    expect(result.inputs.every((file) => !file.includes('node_modules'))).toBe(true)
  })

  it('writes the asset file with sorted handles', async () => {
    const { result, asset } = await compile()
    expect(result.version).toMatch(/^[a-f0-9]{20}$/)
    expect(result.dependencies.sort()).toEqual([
      'react-jsx-runtime',
      'wp-block-editor',
      'wp-blocks',
    ])
    expect(asset).toBe(
      renderAssetPhp(['react-jsx-runtime', 'wp-block-editor', 'wp-blocks'], result.version)
    )
  })

  it('is deterministic', async () => {
    const first = await compile('a/index.js')
    const second = await compile('b/index.js')
    expect(second.js).toBe(first.js)
    expect(second.asset).toBe(first.asset)
  })
})

const MODULE_ENTRY = `import { store, getContext } from '@wordpress/interactivity'
import { clamp } from './util'
store('t/x', {
  actions: {
    toggle() {
      const context = getContext<{ open: boolean }>()
      context.open = !context.open
    },
    async go() {
      const { actions } = await import('@wordpress/interactivity-router')
      actions.navigate('/')
    },
  },
  state: { size: clamp(5) },
})
`

describe('compileWpScript (script module)', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(realpathSync(tmpdir()), 'stratawp-compile-module-'))
    await mkdir(join(root, 'src'), { recursive: true })
    await writeFile(join(root, 'src/view.ts'), MODULE_ENTRY)
    await writeFile(
      join(root, 'src/util.ts'),
      'export const clamp = (n: number) => Math.min(n, 3)\n'
    )
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  async function compile(outName = 'out/view.js') {
    const outFile = join(root, outName)
    const result = await compileWpScript({
      root,
      entry: join(root, 'src/view.ts'),
      outFile,
      module: true,
    })
    const js = await readFile(outFile, 'utf-8')
    const asset = await readFile(outFile.replace(/\.js$/, '.asset.php'), 'utf-8')
    return { result, js, asset }
  }

  it('emits an ES module that imports @wordpress script modules and bundles local code', async () => {
    const { js } = await compile()
    expect(js).toMatch(/^import\s.*from\s*["']@wordpress\/interactivity["']/m)
    expect(js).toMatch(/import\(\s*["']@wordpress\/interactivity-router["']\s*\)/)
    expect(js).not.toContain('./util')
    expect(js).not.toContain('wp.interactivity')
    expect(js).not.toContain('__stratawpBlock')
  })

  it('writes the asset file with module ids, dynamic imports marked', async () => {
    const { result, asset } = await compile()
    expect(result.version).toMatch(/^[a-f0-9]{20}$/)
    expect(result.dependencies).toEqual(['@wordpress/interactivity'])
    expect(asset).toBe(
      renderModuleAssetPhp(
        ['@wordpress/interactivity'],
        ['@wordpress/interactivity-router'],
        result.version
      )
    )
  })

  it('is deterministic', async () => {
    const first = await compile('a/view.js')
    const second = await compile('b/view.js')
    expect(second.js).toBe(first.js)
    expect(second.asset).toBe(first.asset)
  })
})
