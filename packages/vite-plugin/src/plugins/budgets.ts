/**
 * Performance budgets
 *
 * Measures what a production build sends to the front end, gzip-compressed, and
 * prints it as a short table: the `main` entry's scripts (the entry chunk plus the
 * chunks it imports statically), the CSS those chunks carry, and each block's
 * front-end script(s) and style(s) in `dist/blocks/<name>`. The editor entry and a
 * block's editor script and style are left out: they never load on the front end.
 * Sizes over `performance.budgets` are warnings; they fail a build in CI unless
 * STRATAWP_BUDGETS=warn.
 */
import type { Plugin } from 'vite'
import fs from 'fs'
import path from 'path'
import { gzipSync } from 'zlib'
import type { PerformanceBudgets } from '../types'

/** The part of a Rollup output chunk the measurement reads. */
export interface BudgetChunk {
  type: 'chunk'
  fileName: string
  name: string
  isEntry: boolean
  imports: string[]
  code: string
  viteMetadata?: { importedCss?: Iterable<string> }
}

/** The part of a Rollup output asset the measurement reads. */
export interface BudgetAsset {
  type: 'asset'
  fileName: string
  source: string | Uint8Array
}

export type BudgetBundle = Record<string, BudgetChunk | BudgetAsset>

export interface EntrySizes {
  /** Gzip bytes of the entry chunk and its static imports. */
  js: number
  /** Gzip bytes of the CSS files those chunks import. */
  css: number
  jsFiles: string[]
  cssFiles: string[]
}

export interface BlockSize {
  /** Folder name under `dist/blocks`. */
  name: string
  /** Gzip bytes of the block's front-end scripts and styles. */
  size: number
  files: string[]
}

export interface BuildSizes {
  /** Null when the build has no `main` entry. */
  entry: EntrySizes | null
  blocks: BlockSize[]
}

export interface BudgetFailure {
  /** What is over: `js`, `css` or `blocks/<name>`. */
  label: string
  size: number
  budget: number
}

export type BudgetMode = 'error' | 'warn'

const PREFIX = 'budgets:'

export const BUDGETS_OPT_OUT =
  'Sizes over performance.budgets fail CI builds. Make the files smaller or raise the budget, or set STRATAWP_BUDGETS=warn to report them as warnings.'

/** The entry the front end loads; `editor` loads only in the block editor. */
const FRONT_END_ENTRY = 'main'

/** block.json fields whose `file:` sources load on the front end. */
const FRONT_END_BLOCK_FIELDS = ['script', 'viewScript', 'viewScriptModule', 'style', 'viewStyle']

const FILE_PREFIX = 'file:./'

export function gzipSize(content: string | Uint8Array): number {
  return gzipSync(content).length
}

/**
 * Sizes of the `main` entry: its chunk plus every chunk it imports statically,
 * directly or through another chunk, and the CSS files those chunks import.
 * Dynamic imports and other entries are not followed. Null without that entry.
 */
export function measureEntry(bundle: BudgetBundle, entryName = FRONT_END_ENTRY): EntrySizes | null {
  const entry = Object.values(bundle).find(
    (file): file is BudgetChunk => file.type === 'chunk' && file.isEntry && file.name === entryName
  )
  if (!entry) return null

  const jsFiles = new Set<string>()
  const cssFiles = new Set<string>()
  const queue = [entry.fileName]
  let js = 0
  let css = 0
  while (queue.length > 0) {
    const fileName = queue.shift() as string
    const chunk = bundle[fileName]
    if (jsFiles.has(fileName) || chunk?.type !== 'chunk') continue
    jsFiles.add(fileName)
    js += gzipSize(chunk.code)
    queue.push(...chunk.imports)
    for (const cssFile of chunk.viteMetadata?.importedCss ?? []) {
      const asset = bundle[cssFile]
      if (cssFiles.has(cssFile) || asset?.type !== 'asset') continue
      cssFiles.add(cssFile)
      css += gzipSize(asset.source)
    }
  }
  return { js, css, jsFiles: [...jsFiles], cssFiles: [...cssFiles] }
}

/** The files in a compiled block.json that load on the front end, relative to its folder. */
export function frontEndBlockFiles(blockJson: Record<string, unknown>): string[] {
  const files = new Set<string>()
  for (const field of FRONT_END_BLOCK_FIELDS) {
    const value = blockJson[field]
    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item === 'string' && item.startsWith(FILE_PREFIX)) {
        files.add(item.slice(FILE_PREFIX.length))
      }
    }
  }
  return [...files]
}

/**
 * Front-end size of each block in `<outDir>/blocks`, read from the compiled
 * block.json. Folders without a readable block.json are skipped, and so are
 * files that block.json names but the folder does not hold.
 */
export function measureBlocks(blocksDir: string): BlockSize[] {
  if (!fs.existsSync(blocksDir)) return []
  const sizes: BlockSize[] = []
  for (const entry of fs.readdirSync(blocksDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const dir = path.join(blocksDir, entry.name)
    let blockJson: Record<string, unknown>
    try {
      blockJson = JSON.parse(fs.readFileSync(path.join(dir, 'block.json'), 'utf-8'))
    } catch {
      continue
    }
    const files = frontEndBlockFiles(blockJson).filter((file) =>
      fs.existsSync(path.join(dir, file))
    )
    const size = files.reduce(
      (total, file) => total + gzipSize(fs.readFileSync(path.join(dir, file))),
      0
    )
    sizes.push({ name: entry.name, size, files })
  }
  return sizes.sort((a, b) => a.name.localeCompare(b.name))
}

/** Every measured size over its budget. A budget that is not set is not checked. */
export function evaluateBudgets(sizes: BuildSizes, budgets: PerformanceBudgets): BudgetFailure[] {
  const failures: BudgetFailure[] = []
  const check = (label: string, size: number, budget: number | undefined): void => {
    if (typeof budget === 'number' && size > budget) failures.push({ label, size, budget })
  }
  if (sizes.entry) {
    check('js', sizes.entry.js, budgets.js)
    check('css', sizes.entry.css, budgets.css)
  }
  for (const block of sizes.blocks) check(`blocks/${block.name}`, block.size, budgets.blocks)
  return failures
}

/** True when `CI` is set to anything but an empty string, `0` or `false`. */
function isCI(env: NodeJS.ProcessEnv): boolean {
  const ci = env.CI
  return ci !== undefined && ci !== '' && ci !== '0' && ci.toLowerCase() !== 'false'
}

/** `error` in CI, `warn` elsewhere; STRATAWP_BUDGETS=warn or =error overrides both. */
export function budgetMode(env: NodeJS.ProcessEnv = process.env): BudgetMode {
  const setting = env.STRATAWP_BUDGETS?.trim().toLowerCase()
  if (setting === 'warn' || setting === 'error') return setting
  return isCI(env) ? 'error' : 'warn'
}

export function formatBytes(bytes: number): string {
  return bytes < 1000 ? `${bytes} B` : `${(bytes / 1000).toFixed(2)} kB`
}

export function describeFailure(failure: BudgetFailure): string {
  return `${PREFIX} ${failure.label} is ${formatBytes(failure.size)} gzip, over the ${formatBytes(failure.budget)} budget`
}

/** The size table printed after a production build, one line per row. */
export function formatSizeTable(sizes: BuildSizes, budgets: PerformanceBudgets = {}): string[] {
  const rows: Array<[label: string, size: number, budget: number | undefined]> = []
  if (sizes.entry) {
    rows.push([`${FRONT_END_ENTRY} js`, sizes.entry.js, budgets.js])
    rows.push([`${FRONT_END_ENTRY} css`, sizes.entry.css, budgets.css])
  }
  for (const block of sizes.blocks) rows.push([`blocks/${block.name}`, block.size, budgets.blocks])
  if (rows.length === 0) return []

  const labelWidth = Math.max(...rows.map(([label]) => label.length))
  const sizeWidth = Math.max(...rows.map(([, size]) => formatBytes(size).length))
  const lines = rows.map(([label, size, budget]) => {
    const line = `${label.padEnd(labelWidth)}  ${formatBytes(size).padStart(sizeWidth)}`
    if (typeof budget !== 'number') return line
    return `${line}  budget ${formatBytes(budget)}${size > budget ? '  over' : ''}`
  })
  return ['Front-end sizes (gzip):', ...lines]
}

/**
 * The error that fails a build for sizes over budget, or null when the build passes:
 * nothing is over, or the gate is off (outside CI, or STRATAWP_BUDGETS=warn).
 */
export function budgetGateError(
  failures: BudgetFailure[],
  env: NodeJS.ProcessEnv = process.env
): string | null {
  if (failures.length === 0 || budgetMode(env) !== 'error') return null
  return `${failures.map(describeFailure).join('\n')}\n${PREFIX} ${BUDGETS_OPT_OUT}`
}

export function strataWPBudgets(budgets: PerformanceBudgets = {}): Plugin {
  let root = process.cwd()
  let outDir = 'dist'
  let isBuild = false
  let entry: EntrySizes | null = null

  return {
    name: 'stratawp:budgets',

    configResolved(config) {
      root = config.root
      outDir = config.build.outDir
      isBuild = config.command === 'build'
    },

    buildStart() {
      entry = null
    },

    writeBundle(_options, bundle) {
      entry = measureEntry(bundle as BudgetBundle) ?? entry
    },

    // Blocks are compiled into dist/blocks in the blocks plugin's closeBundle, so
    // this one runs after it (sequential). Vite also calls closeBundle when the dev
    // server closes; nothing is measured there.
    closeBundle: {
      sequential: true,
      order: 'post',
      handler() {
        if (!isBuild) return
        const sizes: BuildSizes = {
          entry,
          blocks: measureBlocks(path.resolve(root, outDir, 'blocks')),
        }
        const table = formatSizeTable(sizes, budgets)
        if (table.length > 0) console.log(`\n  ${table.join('\n  ')}\n`)

        const failures = evaluateBudgets(sizes, budgets)
        const gate = budgetGateError(failures)
        if (gate) throw new Error(gate)
        for (const failure of failures) this.warn(describeFailure(failure))
      },
    },
  }
}
