import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { compileWpScript } from '../compile-wp-script'
import { renderAssetPhp } from '../wp-scripts'

const ENTRY = `import { registerBlockType } from '@wordpress/blocks'
import { useBlockProps } from '@wordpress/block-editor'
import '../style.css'
registerBlockType('t/x', { edit: () => <div {...useBlockProps()}>x</div>, save: () => null })
`

describe('compileWpScript', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'stratawp-compile-'))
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
