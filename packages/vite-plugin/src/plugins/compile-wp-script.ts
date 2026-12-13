import { build } from 'vite'
import type { Rollup } from 'vite'
import { createHash } from 'crypto'
import { mkdir, writeFile } from 'fs/promises'
import { dirname, resolve } from 'path'
import { renderAssetPhp, wpGlobalFor, wpHandleFor } from './wp-scripts'

export interface CompileWpScriptOptions {
  /** Project root the entry resolves against. */
  root: string
  /** Script entry (absolute, or relative to `root`). */
  entry: string
  /** Output `.js` path; the `.asset.php` file is written next to it. */
  outFile: string
}

/**
 * Compile one script entry into a classic (IIFE) WordPress script.
 *
 * `@wordpress/*` packages and React are left external and read from
 * WordPress's globals (`wp.blocks`, `React`, ...). Their script handles are
 * written to a sibling `.asset.php` file with a content-hash version, so
 * WordPress enqueues the dependencies and busts caches. CSS imported by the
 * entry is ignored here; block styles ship through block.json instead.
 */
export async function compileWpScript(
  opts: CompileWpScriptOptions
): Promise<{ dependencies: string[]; version: string }> {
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
      lib: { entry, formats: ['iife'], name: '__stratawpBlock' },
      rollupOptions: {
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

  const dependencies = [
    ...new Set(chunk.imports.map(wpHandleFor).filter((h): h is string => h !== null)),
  ].sort()
  const version = createHash('sha256').update(chunk.code).digest('hex').slice(0, 20)

  await mkdir(dirname(opts.outFile), { recursive: true })
  await writeFile(opts.outFile, chunk.code, 'utf-8')
  await writeFile(
    opts.outFile.replace(/\.js$/, '.asset.php'),
    renderAssetPhp(dependencies, version),
    'utf-8'
  )

  return { dependencies, version }
}
