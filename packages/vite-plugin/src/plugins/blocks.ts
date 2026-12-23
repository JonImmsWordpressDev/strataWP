import type { Plugin } from 'vite'
import fg from 'fast-glob'
import { existsSync } from 'fs'
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'fs/promises'
import { join, dirname, relative, resolve, basename, isAbsolute } from 'path'
import pc from 'picocolors'
import type { BlockOptions, BlockMetadata } from '../types'
import { generateBlockAttributeTypes, generateBlockTypesBundle } from './block-types'
import { compileWpScript } from './compile-wp-script'
import { planBlockJson } from './wp-scripts'

type DiscoveredBlock = BlockMetadata & { _path: string; _dir: string }

const REBUILD_DEBOUNCE_MS = 100

/**
 * Auto-discover and register WordPress blocks
 */
export function strataWPBlocks(options: BlockOptions = {}): Plugin {
  const {
    dir = 'src/blocks',
    autoRegister = true,
    pattern = '**/block.json',
    exportTypes = false,
    editorScript = 'src/js/editor.ts',
  } = options

  let blocks: DiscoveredBlock[] = []
  let rootDir: string
  let isBuild = false

  return {
    name: 'stratawp:blocks',

    async configResolved(config) {
      rootDir = config.root
      isBuild = config.command === 'build'
    },

    async buildStart() {
      const found = await discoverBlocks(rootDir, dir, pattern)
      blocks = found.blocks
      for (const block of blocks) this.addWatchFile(join(rootDir, block._path))
      for (const failed of found.failed) this.warn(`Failed to parse block.json at ${failed}`)

      if (blocks.length > 0) {
        console.log(pc.cyan(`\n  ⚒️  Found ${blocks.length} block(s):`))
        blocks.forEach((block) => {
          console.log(pc.dim(`     • ${block.name}`))
        })
        console.log()
      }
    },

    async generateBundle() {
      if (exportTypes && blocks.length > 0) {
        const subdir = typeof exportTypes === 'string' ? exportTypes.replace(/^\/+|\/+$/g, '') : ''
        this.emitFile({
          type: 'asset',
          fileName: subdir ? `${subdir}/block-attributes.d.ts` : 'block-attributes.d.ts',
          source: generateBlockTypesBundle(blocks),
        })
      }

      if (!autoRegister) return

      if (await writeBlockRegistration(rootDir, blocks)) {
        console.log(pc.green(`  ✓ Generated block registration: inc/blocks-generated.php`))
      }
      if (blocks.length === 0) return

      const typesWritten = await writeBlockAttributeTypes(rootDir, blocks, (message) =>
        this.warn(message)
      )
      if (typesWritten > 0) {
        console.log(pc.green(`  ✓ Generated block attribute types: ${typesWritten} file(s)`))
      }
    },

    // Compile blocks and the editor script into dist/ after a production build.
    // In dev, Vite also calls closeBundle when the server closes, so skip it there.
    async closeBundle() {
      if (!isBuild) return
      await buildBlocks(rootDir, blocks, editorScript)
      console.log(pc.green(`  ✓ Compiled ${blocks.length} block(s) into dist/blocks`))
    },

    // Compile once when the dev server starts, so the editor is never empty on
    // a fresh clone, then recompile (debounced) on changes under the blocks dir
    // or to a file a block or the editor script imports. Only the blocks that
    // own or import the changed files are rebuilt; everything is rebuilt when
    // a block is added or removed, or a changed file belongs to no block.
    async configureServer(server) {
      const blocksRoot = resolve(rootDir, dir)
      const editorEntry = editorScript === false ? null : resolve(rootDir, editorScript)
      const graph: BuildGraph = new Map()
      const watchedImports = new Set<string>()
      let knownUnits: string[] | null = null
      let pending = new Set<string>()
      let queue: Promise<void> = Promise.resolve()
      let timer: ReturnType<typeof setTimeout> | null = null
      let buildFailed = false

      const rebuild = (changed: string[] | null): Promise<void> => {
        queue = queue.then(async () => {
          buildFailed = false
          try {
            const found = await discoverBlocks(rootDir, dir, pattern)
            blocks = found.blocks
            for (const failed of found.failed) {
              console.warn(pc.yellow(`  Failed to parse block.json at ${failed}`))
            }
            if (autoRegister) {
              await writeBlockRegistration(rootDir, blocks)
              await writeBlockAttributeTypes(rootDir, blocks, (message) =>
                console.warn(pc.yellow(`  ${message}`))
              )
            }

            const units = blocks.map((block) => block._dir)
            if (editorEntry !== null && existsSync(editorEntry)) units.push(EDITOR_UNIT)
            const sameUnits =
              knownUnits !== null &&
              knownUnits.length === units.length &&
              units.every((unit) => knownUnits!.includes(unit))
            knownUnits = units
            const blockDirs = new Map(
              blocks.map((block) => [block._dir, resolve(rootDir, block._dir)])
            )
            const plan =
              changed !== null && sameUnits ? planRebuild(changed, units, graph, blockDirs) : 'all'

            const failures = await buildBlocks(rootDir, blocks, editorScript, {
              keepGoing: true,
              graph,
              only: plan === 'all' ? undefined : plan,
            })
            for (const failure of failures) {
              console.error(pc.red(`  ✗ Block build failed (${failure.label}): ${failure.message}`))
            }
            buildFailed = failures.length > 0
            if (plan !== 'all') {
              const names = plan.map((unit) =>
                unit === EDITOR_UNIT ? 'editor script' : basename(unit)
              )
              console.log(
                pc.dim(`  Rebuilt ${names.join(', ')} (${plan.length} of ${units.length})`)
              )
            }

            // Watch the files outside the blocks dir that the builds import.
            for (const inputs of graph.values()) {
              for (const file of inputs) {
                if (watchedImports.has(file) || isInsideBlocksRoot(file)) continue
                watchedImports.add(file)
                server.watcher.add(file)
              }
            }
          } catch (error) {
            buildFailed = true
            console.error(pc.red(`  ✗ Block build failed: ${(error as Error).message}`))
          }
        })
        return queue
      }

      const isInsideBlocksRoot = (abs: string): boolean => {
        const rel = relative(blocksRoot, abs)
        return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
      }

      const isWatched = (file: string): boolean => {
        const abs = resolve(file)
        if (editorEntry !== null && abs === editorEntry) return true
        return isInsideBlocksRoot(abs) || watchedImports.has(abs)
      }

      const onFileEvent = (file: string): void => {
        if (!isWatched(file)) return
        // Generated, and only types: rebuilding for it would reload the page twice.
        if (basename(file) === 'block-attributes.ts') return
        pending.add(resolve(file))
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          timer = null
          const changed = [...pending]
          pending = new Set()
          void rebuild(changed).then(() => {
            if (buildFailed) return
            console.log(pc.cyan('  ⚒️  Blocks rebuilt, reloading...'))
            server.ws.send({ type: 'full-reload' })
          })
        }, REBUILD_DEBOUNCE_MS)
      }

      server.watcher.add(blocksRoot)
      server.watcher.on('change', onFileEvent)
      server.watcher.on('add', onFileEvent)
      server.watcher.on('unlink', onFileEvent)

      await rebuild(null)
    },
  }
}

/**
 * Find and parse every block.json under `dir`, sorted by path so generated
 * output is deterministic across machines.
 */
async function discoverBlocks(
  rootDir: string,
  dir: string,
  pattern: string
): Promise<{ blocks: DiscoveredBlock[]; failed: string[] }> {
  const blockJsonFiles = await fg(join(dir, pattern), { cwd: rootDir, absolute: true })

  // fast-glob returns readdir order, which varies by filesystem and
  // platform — sort so generated output (a committed file) is
  // deterministic across machines.
  blockJsonFiles.sort()

  const blocks: DiscoveredBlock[] = []
  const failed: string[] = []

  for (const blockJsonPath of blockJsonFiles) {
    try {
      const blockMeta: BlockMetadata = JSON.parse(await readFile(blockJsonPath, 'utf-8'))
      blocks.push({
        ...blockMeta,
        _path: relative(rootDir, blockJsonPath),
        _dir: relative(rootDir, dirname(blockJsonPath)),
      })
    } catch {
      failed.push(blockJsonPath)
    }
  }

  return { blocks, failed }
}

/**
 * Write `inc/blocks-generated.php` when its content changes. Returns true when
 * written. With no blocks the file is only rewritten (to an empty list) when it
 * already exists, so a deleted last block is not still registered.
 */
async function writeBlockRegistration(
  rootDir: string,
  blocks: DiscoveredBlock[]
): Promise<boolean> {
  const outputPath = join(rootDir, 'inc/blocks-generated.php')
  if (blocks.length === 0 && !existsSync(outputPath)) return false
  const content = generateBlockRegistration(blocks)
  let existing: string | null = null
  try {
    existing = await readFile(outputPath, 'utf-8')
  } catch {
    existing = null
  }
  if (existing === content) return false
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, content, 'utf-8')
  return true
}

/**
 * Write `block-attributes.ts` next to each block that has an editor script:
 * the attribute types its edit.tsx imports. The files live in src/ (not dist/),
 * are committed, and the contracts:types:check drift gate verifies them.
 * Only changed files are written, so the dev server's watcher does not loop.
 * Returns how many were written.
 */
async function writeBlockAttributeTypes(
  rootDir: string,
  blocks: DiscoveredBlock[],
  warn: (message: string) => void
): Promise<number> {
  let written = 0
  for (const block of blocks) {
    // A PHP-only block (no editorScript) has no script to import the types.
    if (!block.editorScript) continue
    try {
      const { fileName, content } = generateBlockAttributeTypes(block)
      const typesPath = join(rootDir, block._dir, fileName)
      const existing = await readFile(typesPath, 'utf-8').catch(() => null)
      if (existing === content) continue
      await writeFile(typesPath, content, 'utf-8')
      written++
    } catch {
      warn(`Failed to generate attribute types for ${block.name}`)
    }
  }
  return written
}

/** Whether `file` is `dir` itself or inside it. */
function isInside(dir: string, file: string): boolean {
  const rel = relative(dir, file)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** Key of the theme's editor script in a {@link BuildGraph}. */
export const EDITOR_UNIT = '<editor>'

/**
 * The source files each build unit was last built from: a block (keyed by its
 * `_dir`) or the editor script ({@link EDITOR_UNIT}).
 */
export type BuildGraph = Map<string, Set<string>>

/**
 * Which units a dev rebuild needs for a set of changed files (absolute paths):
 * each block whose folder holds a changed file, each unit whose last build read
 * one, and each unit with no successful build yet. Returns 'all' when a changed
 * file belongs to no unit, so shared code nobody was known to import still
 * rebuilds everything.
 */
export function planRebuild(
  changed: Iterable<string>,
  units: string[],
  graph: BuildGraph,
  blockDirs: Map<string, string>
): string[] | 'all' {
  const plan = new Set(units.filter((unit) => !graph.has(unit)))
  for (const file of changed) {
    let owned = false
    for (const unit of units) {
      const dir = blockDirs.get(unit)
      if ((dir !== undefined && isInside(dir, file)) || graph.get(unit)?.has(file)) {
        plan.add(unit)
        owned = true
      }
    }
    if (!owned) return 'all'
  }
  return units.filter((unit) => plan.has(unit))
}

/**
 * Compile each block into `dist/blocks/<name>/` (rewritten block.json, compiled
 * scripts and script modules with `.asset.php` files, and copies of render/style files), and the
 * theme's editor script into `dist/editor/editor.js` when the entry exists.
 *
 * With `only`, just those units (block `_dir`s and {@link EDITOR_UNIT}) are
 * built and stale folders are not pruned. With `graph`, each unit's source
 * files are recorded after a successful build and dropped after a failed one.
 */
export async function buildBlocks(
  root: string,
  blocks: Array<BlockMetadata & { _dir: string }>,
  editorScript: string | false,
  options: { keepGoing?: boolean; graph?: BuildGraph; only?: string[] } = {}
): Promise<BuildFailure[]> {
  const failures: BuildFailure[] = []
  const { graph, only } = options
  const wanted = (unit: string): boolean => only === undefined || only.includes(unit)
  // With keepGoing (dev), a failing unit is recorded and skipped so the
  // others still build. Without it (production), the first failure throws.
  const attempt = async (
    unit: string,
    label: string,
    run: () => Promise<string[]>
  ): Promise<void> => {
    try {
      const inputs = await run()
      graph?.set(unit, new Set(inputs))
    } catch (error) {
      graph?.delete(unit)
      if (!options.keepGoing) throw error
      failures.push({ label, message: (error as Error).message })
    }
  }

  if (only === undefined) await pruneStaleBlocks(root, blocks)

  for (const block of blocks) {
    if (!wanted(block._dir)) continue
    await attempt(block._dir, block.name, () => buildBlock(root, block))
  }

  if (editorScript !== false && wanted(EDITOR_UNIT)) {
    const entry = resolve(root, editorScript)
    if (existsSync(entry)) {
      await attempt(EDITOR_UNIT, 'editor script', async () => {
        const result = await compileWpScript({
          root,
          entry,
          outFile: join(root, 'dist/editor/editor.js'),
        })
        return result.inputs
      })
    }
  }

  return failures
}

/**
 * Delete `dist/blocks/<name>` folders with no block in this build, so a block
 * removed from `src/blocks` stops shipping. Returns the folder names removed.
 */
export async function pruneStaleBlocks(
  root: string,
  blocks: Array<{ _dir: string }>
): Promise<string[]> {
  const distBlocks = join(root, 'dist/blocks')
  if (!existsSync(distBlocks)) return []
  const keep = new Set(blocks.map((block) => basename(block._dir)))
  const removed: string[] = []
  for (const entry of await readdir(distBlocks, { withFileTypes: true })) {
    if (!entry.isDirectory() || keep.has(entry.name)) continue
    await rm(join(distBlocks, entry.name), { recursive: true, force: true })
    removed.push(entry.name)
  }
  return removed.sort()
}

interface BuildFailure {
  label: string
  message: string
}

/** Build one block; returns the source files it was built from. */
async function buildBlock(
  root: string,
  block: BlockMetadata & { _dir: string }
): Promise<string[]> {
  const meta: Record<string, unknown> = { ...block }
  delete meta._dir
  delete meta._path
  const srcDir = join(root, block._dir)
  const outDir = join(root, 'dist/blocks', basename(block._dir))
  const plan = planBlockJson(meta)

  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })

  const inputs: string[] = []

  for (const script of plan.scripts) {
    const result = await compileWpScript({
      root,
      entry: join(srcDir, script.src),
      outFile: join(outDir, script.out),
    })
    inputs.push(...result.inputs)
  }

  for (const module of plan.modules) {
    const result = await compileWpScript({
      root,
      entry: join(srcDir, module.src),
      outFile: join(outDir, module.out),
      module: true,
    })
    inputs.push(...result.inputs)
  }

  for (const copy of plan.copies) {
    const target = join(outDir, copy)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(join(srcDir, copy), target)
  }

  await writeFile(
    join(outDir, 'block.json'),
    JSON.stringify(plan.blockJson, null, 2) + '\n',
    'utf-8'
  )
  return inputs
}

/**
 * Generate `inc/blocks-generated.php`: a data file returning the sorted block
 * directory names that core registers from `dist/blocks/<name>`.
 */
function generateBlockRegistration(blocks: DiscoveredBlock[]): string {
  const names = [...new Set(blocks.map((block) => basename(block._dir)))].sort()
  const list = names.map((name) => `'${name}'`).join(', ')
  const array = names.length > 0 ? `array( ${list} )` : 'array()'
  return `<?php\n// Generated by @stratawp/vite-plugin. Do not edit.\nreturn ${array};\n`
}
