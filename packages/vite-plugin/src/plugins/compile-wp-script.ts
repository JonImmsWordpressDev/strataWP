import { build } from 'vite'
import type { Rollup } from 'vite'
import { createHash } from 'crypto'
import { mkdir, writeFile } from 'fs/promises'
import { dirname, isAbsolute, resolve } from 'path'
import {
  renderAssetPhp,
  renderModuleAssetPhp,
  wpGlobalFor,
  wpHandleFor,
  wpModuleIdFor,
} from './wp-scripts'

export interface CompileWpScriptOptions {
  /** Project root the entry resolves against. */
  root: string
  /** Script entry (absolute, or relative to `root`). */
  entry: string
  /** Output `.js` path; the `.asset.php` file is written next to it. */
  outFile: string
  /**
   * Compile a script module (block.json `viewScriptModule`) instead of a
   * classic script: an ES module that keeps `@wordpress/*` imports as module
   * imports, with their module ids as dependencies.
   */
  module?: boolean
}

/**
 * Compile one script entry into a classic (IIFE) WordPress script.
 *
 * `@wordpress/*` packages and React are left external and read from
 * WordPress's globals (`wp.blocks`, `React`, ...). Their script handles are
 * written to a sibling `.asset.php` file with a content-hash version, so
 * WordPress enqueues the dependencies and busts caches. CSS imported by the
 * entry is ignored here; block styles ship through block.json instead.
 *
 * With `module: true` the output is an ES module instead. `@wordpress/*`
 * packages stay external as module imports (`@wordpress/interactivity`, ...)
 * and the asset file lists their module ids, dynamic imports marked
 * `'import' => 'dynamic'`, the way `wp-scripts` writes them.
 */
export async function compileWpScript(
  opts: CompileWpScriptOptions
): Promise<{ dependencies: string[]; version: string; inputs: string[] }> {
  const entry = resolve(opts.root, opts.entry)

  const result = await build({
    configFile: false,
    plugins: [],
    logLevel: 'silent',
    root: opts.root,
    publicDir: false,
    mode: 'production',
    // A classic script has no `process`; bundled packages may still read it.
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    esbuild: { jsx: 'automatic', jsxImportSource: 'react', jsxDev: false },
    build: {
      write: false,
      emptyOutDir: false,
      copyPublicDir: false,
      // Only the script chunk is kept. Vite 6+ names a library's CSS after
      // package.json `name` and fails without one; a fixed name keeps a
      // theme without `name` building (Vite 5 ignores the option).
      lib: opts.module
        ? { entry, formats: ['es'], fileName: 'module', cssFileName: 'style' }
        : { entry, formats: ['iife'], name: '__stratawpBlock', cssFileName: 'style' },
      rollupOptions: opts.module
        ? { external: (id) => wpModuleIdFor(id) !== null }
        : {
            external: (id) => wpGlobalFor(id) !== null,
            output: {
              globals: (id) => wpGlobalFor(id)!,
            },
          },
    },
  })

  const outputs = Array.isArray(result) ? result : [result as Rollup.RollupOutput]
  const chunk = outputs
    .flatMap((o) => o.output)
    .find((item): item is Rollup.OutputChunk => item.type === 'chunk')

  if (!chunk) {
    throw new Error(`No script was produced for ${opts.entry}`)
  }

  const version = createHash('sha256').update(chunk.code).digest('hex').slice(0, 20)
  const pick = (ids: string[], map: (id: string) => string | null): string[] =>
    [...new Set(ids.map(map).filter((h): h is string => h !== null))].sort()

  let dependencies: string[]
  let assetPhp: string
  if (opts.module) {
    dependencies = pick(chunk.imports, wpModuleIdFor)
    const dynamic = pick(chunk.dynamicImports, wpModuleIdFor)
    assetPhp = renderModuleAssetPhp(dependencies, dynamic, version)
  } else {
    dependencies = pick(chunk.imports, wpHandleFor)
    assetPhp = renderAssetPhp(dependencies, version)
  }

  await mkdir(dirname(opts.outFile), { recursive: true })
  await writeFile(opts.outFile, chunk.code, 'utf-8')
  await writeFile(opts.outFile.replace(/\.js$/, '.asset.php'), assetPhp, 'utf-8')

  return { dependencies, version, inputs: sourceFiles(chunk.moduleIds) }
}

/**
 * The project source files a chunk was built from: absolute paths, without
 * virtual modules, query strings or anything under node_modules.
 */
export function sourceFiles(moduleIds: readonly string[]): string[] {
  const files = new Set<string>()
  for (const id of moduleIds) {
    if (id.startsWith('\0')) continue
    const file = id.split('?')[0]
    if (!isAbsolute(file) || /[\\/]node_modules[\\/]/.test(file)) continue
    files.add(resolve(file))
  }
  return [...files].sort()
}
