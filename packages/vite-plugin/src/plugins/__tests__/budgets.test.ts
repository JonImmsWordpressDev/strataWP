import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'vite'
import {
  budgetGateError,
  budgetMode,
  evaluateBudgets,
  formatSizeTable,
  frontEndBlockFiles,
  measureBlocks,
  measureEntry,
  strataWPBudgets,
} from '../budgets'
import type { BudgetBundle, BudgetChunk, BuildSizes } from '../budgets'
import { strataWPBlocks } from '../blocks'
import { strataWPPerformance } from '../performance'

const gz = (content: string): number => gzipSync(content).length

function chunk(
  fileName: string,
  code: string,
  extra: Partial<BudgetChunk> & { css?: string[] } = {}
): BudgetChunk {
  const { css, ...rest } = extra
  return {
    type: 'chunk',
    fileName,
    name: fileName.replace(/^js\/|\..*$/g, ''),
    isEntry: false,
    imports: [],
    code,
    viteMetadata: { importedCss: new Set(css ?? []) },
    ...rest,
  }
}

const MAIN = 'console.log("main")'.repeat(20)
const VENDOR = 'console.log("vendor")'.repeat(30)
const SHARED = 'console.log("shared")'.repeat(10)
const LAZY = 'console.log("lazy")'.repeat(50)
const EDITOR = 'console.log("editor")'.repeat(80)
const MAIN_CSS = '.main{color:red}'.repeat(20)
const VENDOR_CSS = '.vendor{color:blue}'.repeat(10)
const EDITOR_CSS = '.editor{color:green}'.repeat(40)

const BUNDLE: BudgetBundle = {
  'js/main.js': chunk('js/main.js', MAIN, {
    isEntry: true,
    imports: ['js/vendor.js', 'js/shared.js'],
    css: ['css/main.css'],
  }),
  // Imports shared too: a chunk reached twice is counted once.
  'js/vendor.js': chunk('js/vendor.js', VENDOR, {
    imports: ['js/shared.js'],
    css: ['css/vendor.css', 'css/main.css'],
  }),
  'js/shared.js': chunk('js/shared.js', SHARED),
  'js/lazy.js': chunk('js/lazy.js', LAZY, { css: ['css/editor.css'] }),
  'js/editor.js': chunk('js/editor.js', EDITOR, {
    isEntry: true,
    imports: ['js/shared.js'],
    css: ['css/editor.css'],
  }),
  'css/main.css': { type: 'asset', fileName: 'css/main.css', source: MAIN_CSS },
  'css/vendor.css': {
    type: 'asset',
    fileName: 'css/vendor.css',
    source: new TextEncoder().encode(VENDOR_CSS),
  },
  'css/editor.css': { type: 'asset', fileName: 'css/editor.css', source: EDITOR_CSS },
}

function blocksDir(blocks: Record<string, Record<string, string>>): string {
  const dir = mkdtempSync(join(tmpdir(), 'stratawp-budgets-'))
  for (const [name, files] of Object.entries(blocks)) {
    mkdirSync(join(dir, name))
    for (const [file, content] of Object.entries(files))
      writeFileSync(join(dir, name, file), content)
  }
  return dir
}

const SIZES: BuildSizes = {
  entry: { js: 500, css: 300, jsFiles: ['js/main.js'], cssFiles: ['css/main.css'] },
  blocks: [
    { name: 'hero', size: 400, files: ['style.css'] },
    { name: 'slider', size: 1200, files: ['view.js', 'style.css'] },
  ],
}

describe('measureEntry', () => {
  it('sums the main entry and its static imports, and the CSS they carry', () => {
    expect(measureEntry(BUNDLE)).toEqual({
      js: gz(MAIN) + gz(VENDOR) + gz(SHARED),
      css: gz(MAIN_CSS) + gz(VENDOR_CSS),
      jsFiles: ['js/main.js', 'js/vendor.js', 'js/shared.js'],
      cssFiles: ['css/main.css', 'css/vendor.css'],
    })
  })

  it('returns null when the build has no main entry', () => {
    const { 'js/main.js': _main, ...rest } = BUNDLE
    expect(measureEntry(rest)).toBeNull()
    // A shared chunk that happens to be named main is not the entry.
    expect(measureEntry({ 'js/main.js': chunk('js/main.js', MAIN) })).toBeNull()
  })

  it('skips imports and CSS files the bundle does not hold', () => {
    const bundle: BudgetBundle = {
      'js/main.js': chunk('js/main.js', MAIN, {
        isEntry: true,
        imports: ['js/gone.js'],
        css: ['css/gone.css'],
      }),
    }
    expect(measureEntry(bundle)).toEqual({
      js: gz(MAIN),
      css: 0,
      jsFiles: ['js/main.js'],
      cssFiles: [],
    })
  })
})

describe('measureBlocks', () => {
  it('lists the front-end files of a block.json, not the editor ones', () => {
    expect(
      frontEndBlockFiles({
        editorScript: 'file:./index.js',
        editorStyle: 'file:./editor.css',
        render: 'file:./render.php',
        script: 'some-registered-handle',
        viewScript: ['file:./view.js', 'wp-api-fetch'],
        viewScriptModule: 'file:./module.js',
        style: ['file:./style.css', 'file:./view.js'],
        viewStyle: 'file:./view.css',
      })
    ).toEqual(['view.js', 'module.js', 'style.css', 'view.css'])
  })

  it('sums the front-end scripts and styles of each block folder', () => {
    const view = 'console.log("view")'.repeat(30)
    const style = '.hero{color:red}'.repeat(15)
    const dir = blocksDir({
      slider: {
        'block.json': JSON.stringify({
          editorScript: 'file:./index.js',
          viewScript: 'file:./view.js',
          style: 'file:./style.css',
          viewStyle: 'file:./missing.css',
        }),
        'index.js': 'console.log("editor")'.repeat(500),
        'view.js': view,
        'style.css': style,
      },
      hero: {
        'block.json': JSON.stringify({ editorScript: 'file:./index.js' }),
        'index.js': 'console.log("editor")',
      },
      broken: { 'block.json': '{ "name": ' },
    })
    writeFileSync(join(dir, 'not-a-block.txt'), '')
    expect(measureBlocks(dir)).toEqual([
      { name: 'hero', size: 0, files: [] },
      { name: 'slider', size: gz(view) + gz(style), files: ['view.js', 'style.css'] },
    ])
  })

  it('returns nothing when the folder does not exist', () => {
    expect(measureBlocks(join(tmpdir(), 'stratawp-budgets-none', 'blocks'))).toEqual([])
  })
})

describe('evaluateBudgets', () => {
  it('checks only the budgets that are set', () => {
    expect(evaluateBudgets(SIZES, {})).toEqual([])
    expect(evaluateBudgets(SIZES, { js: 500, css: 300, blocks: 1200 })).toEqual([])
    expect(evaluateBudgets(SIZES, { js: 499 })).toEqual([{ label: 'js', size: 500, budget: 499 }])
    expect(evaluateBudgets(SIZES, { css: 0, blocks: 1000 })).toEqual([
      { label: 'css', size: 300, budget: 0 },
      { label: 'blocks/slider', size: 1200, budget: 1000 },
    ])
  })

  it('checks blocks, but not js or css, when there is no main entry', () => {
    const sizes = { ...SIZES, entry: null }
    expect(evaluateBudgets(sizes, { js: 1, css: 1, blocks: 500 })).toEqual([
      { label: 'blocks/slider', size: 1200, budget: 500 },
    ])
  })
})

describe('budget gate', () => {
  it('is an error in CI and a warning elsewhere, unless STRATAWP_BUDGETS says otherwise', () => {
    expect(budgetMode({})).toBe('warn')
    expect(budgetMode({ CI: 'false' })).toBe('warn')
    expect(budgetMode({ CI: 'true' })).toBe('error')
    expect(budgetMode({ CI: 'true', STRATAWP_BUDGETS: ' Warn ' })).toBe('warn')
    expect(budgetMode({ STRATAWP_BUDGETS: 'error' })).toBe('error')
  })

  it('gates only failures, and only in error mode', () => {
    const failures = evaluateBudgets(SIZES, { js: 400, blocks: 1000 })
    expect(budgetGateError([], { CI: 'true' })).toBeNull()
    expect(budgetGateError(failures, {})).toBeNull()
    expect(budgetGateError(failures, { CI: 'true', STRATAWP_BUDGETS: 'warn' })).toBeNull()
    expect(budgetGateError(failures, { CI: 'true' })).toBe(
      'budgets: js is 500 B gzip, over the 400 B budget\n' +
        'budgets: blocks/slider is 1.20 kB gzip, over the 1.00 kB budget\n' +
        'budgets: Sizes over performance.budgets fail CI builds. Make the files smaller or raise the budget, or set STRATAWP_BUDGETS=warn to report them as warnings.'
    )
  })
})

describe('formatSizeTable', () => {
  it('lists every size, with the budget where one is set', () => {
    expect(formatSizeTable(SIZES)).toEqual([
      'Front-end sizes (gzip):',
      'main js          500 B',
      'main css         300 B',
      'blocks/hero      400 B',
      'blocks/slider  1.20 kB',
    ])
    expect(formatSizeTable(SIZES, { js: 400, blocks: 1500 })).toEqual([
      'Front-end sizes (gzip):',
      'main js          500 B  budget 400 B  over',
      'main css         300 B',
      'blocks/hero      400 B  budget 1.50 kB',
      'blocks/slider  1.20 kB  budget 1.50 kB',
    ])
  })

  it('prints nothing when there is nothing to measure', () => {
    expect(formatSizeTable({ entry: null, blocks: [] }, { js: 1 })).toEqual([])
  })
})

describe('strataWPBudgets', () => {
  // The gate reads CI and STRATAWP_BUDGETS; start each test outside CI.
  beforeEach(() => {
    vi.stubEnv('CI', '')
    vi.stubEnv('STRATAWP_BUDGETS', '')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function theme(): string {
    const root = mkdtempSync(join(tmpdir(), 'stratawp-budgets-build-'))
    mkdirSync(join(root, 'src/js'), { recursive: true })
    mkdirSync(join(root, 'src/blocks/slider'), { recursive: true })
    writeFileSync(join(root, 'src/js/main.css'), '.site-header { color: rebeccapurple }\n')
    writeFileSync(join(root, 'src/js/main.js'), "import './main.css'\nconsole.log('front end')\n")
    writeFileSync(join(root, 'src/js/editor.js'), `console.log('${'editor '.repeat(200)}')\n`)
    writeFileSync(
      join(root, 'src/blocks/slider/block.json'),
      JSON.stringify({
        name: 'test/slider',
        title: 'Slider',
        category: 'widgets',
        viewScript: 'file:./view.js',
        style: 'file:./style.css',
      })
    )
    writeFileSync(join(root, 'src/blocks/slider/view.js'), "console.log('slider view')\n")
    writeFileSync(join(root, 'src/blocks/slider/style.css'), '.slider { display: flex }\n')
    return root
  }

  async function viteBuild(root: string, budgets?: Parameters<typeof strataWPBudgets>[0]) {
    await build({
      root,
      logLevel: 'silent',
      configFile: false,
      build: {
        outDir: 'dist',
        rollupOptions: {
          input: { main: join(root, 'src/js/main.js'), editor: join(root, 'src/js/editor.js') },
        },
      },
      plugins: [
        strataWPBlocks({ autoRegister: false, editorScript: false }),
        strataWPBudgets(budgets),
      ],
    })
  }

  it('is always part of the performance plugins', () => {
    expect(strataWPPerformance().map((p) => p.name)).toContain('stratawp:budgets')
    expect(strataWPPerformance({ images: false }).map((p) => p.name)).toEqual(['stratawp:budgets'])
  })

  it('prints the size table on a build with no budgets, after the blocks are compiled', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    await viteBuild(theme())
    const table = log.mock.calls.map(([line]) => String(line)).find((l) => l.includes('gzip'))
    expect(table).toMatch(/Front-end sizes \(gzip\):\n {2}main js +\d+ B\n {2}main css +\d+ B\n/)
    expect(table).toMatch(/\n {2}blocks\/slider +\d+ B\n/)
  })

  it('fails a CI build over budget, and STRATAWP_BUDGETS=warn lets it pass', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubEnv('CI', 'true')
    const root = theme()
    await expect(viteBuild(root, { js: 1, css: 100000, blocks: 100000 })).rejects.toThrow(
      /budgets: js is \d+ B gzip, over the 1 B budget[\s\S]*STRATAWP_BUDGETS=warn/
    )
    await expect(viteBuild(root, { js: 100000, css: 100000, blocks: 1 })).rejects.toThrow(
      /budgets: blocks\/slider is \d+ B gzip, over the 1 B budget/
    )
    await expect(viteBuild(root, { js: 100000, css: 100000, blocks: 100000 })).resolves.toBe(
      undefined
    )
    vi.stubEnv('STRATAWP_BUDGETS', 'warn')
    await expect(viteBuild(root, { js: 1, css: 1, blocks: 1 })).resolves.toBeUndefined()
  })

  it('only warns outside CI', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await expect(viteBuild(theme(), { js: 1, css: 1, blocks: 1 })).resolves.toBeUndefined()
  })
})
