import fs from 'fs'
import path from 'path'
import type { Plugin, ResolvedConfig } from 'vite'
import type { AssetOptions } from '../types'

/**
 * Recursively copy a directory, rewriting CSS url() paths for font files.
 */
function copyIconsDir(srcDir: string, destDir: string): void {
  fs.mkdirSync(destDir, { recursive: true })

  const entries = fs.readdirSync(srcDir, { withFileTypes: true })

  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name)
    const destPath = path.join(destDir, entry.name)

    if (entry.isDirectory()) {
      copyIconsDir(srcPath, destPath)
    } else if (entry.name.endsWith('.css')) {
      // Rewrite font url() paths in CSS files
      let content = fs.readFileSync(srcPath, 'utf-8')
      content = content.replace(/url\(\s*['"]?\.\.\/fonts\//g, 'url(./fonts/')
      fs.writeFileSync(destPath, content, 'utf-8')
    } else {
      fs.copyFileSync(srcPath, destPath)
    }
  }
}

/**
 * WordPress-compatible asset handling
 *
 * Ensures assets are output in WordPress-friendly structure
 * and can be properly enqueued by WordPress.
 *
 * Also handles the src/icons/ directory:
 * - Build: copies to dist/icons/ with CSS url() path normalization
 * - Dev: watches for changes and triggers full page reload
 */
export function strataWPAssets(options: AssetOptions = {}): Plugin {
  const { publicDir = 'dist', baseUrl } = options

  let rootDir: string

  return {
    name: 'stratawp:assets',

    config() {
      return {
        publicDir: publicDir,
        base: baseUrl || './',

        build: {
          // Output to WordPress theme structure
          outDir: publicDir,
          emptyOutDir: false, // Don't delete PHP files

          // Asset handling
          assetsDir: '',
          assetsInlineLimit: 0, // Don't inline assets

          // No sourcemap setting here: Vite's default (off) keeps .map files
          // out of production builds, and a theme can still set build.sourcemap.
        },
      }
    },

    configResolved(resolvedConfig: ResolvedConfig) {
      rootDir = resolvedConfig.root
    },

    writeBundle(_options, bundle) {
      // The output folder is never emptied (it also holds dist/blocks, dist/hot and
      // tokens), so drop the hashed files earlier builds wrote and this one did not.
      pruneStaleAssets(path.resolve(rootDir, publicDir), new Set(Object.keys(bundle)))

      const iconsSrc = path.resolve(rootDir, 'src/icons')
      const iconsDest = path.resolve(rootDir, publicDir, 'icons')

      if (!fs.existsSync(iconsSrc)) {
        return
      }

      copyIconsDir(iconsSrc, iconsDest)
    },

    configureServer(server) {
      const iconsSrc = path.resolve(rootDir, 'src/icons')

      if (!fs.existsSync(iconsSrc)) {
        return
      }

      server.watcher.add(iconsSrc)

      server.watcher.on('change', (filePath) => {
        if (filePath.startsWith(iconsSrc)) {
          server.ws.send({ type: 'full-reload', path: '*' })
        }
      })

      server.watcher.on('add', (filePath) => {
        if (filePath.startsWith(iconsSrc)) {
          server.ws.send({ type: 'full-reload', path: '*' })
        }
      })
    },
  }
}

/** Output folders whose files are all hashed build outputs of the main Vite build. */
const PRUNED_DIRS = ['js', 'css', 'fonts']
const HASHED_FILE = /^.+\.[A-Za-z0-9_-]{8}\.(js|mjs|css|map|woff2?|ttf|otf|eot)(\.map)?$/

/**
 * Delete hashed files in dist/js, dist/css and dist/fonts that the current build
 * did not emit. `emitted` holds the bundle's file names relative to the output
 * folder (for example `js/main.Ab12Cd34.js`). Files without a hash, other folders
 * (blocks, images, icons) and anything outside the output folder are left alone.
 * Returns the paths it removed, relative to the output folder.
 */
export function pruneStaleAssets(outDir: string, emitted: Set<string>): string[] {
  const removed: string[] = []
  for (const dir of PRUNED_DIRS) {
    const folder = path.join(outDir, dir)
    if (!fs.existsSync(folder)) continue
    for (const name of fs.readdirSync(folder)) {
      const relative = `${dir}/${name}`
      if (emitted.has(relative) || !HASHED_FILE.test(name)) continue
      const file = path.join(folder, name)
      if (!fs.statSync(file).isFile()) continue
      fs.rmSync(file)
      removed.push(relative)
    }
  }
  return removed
}
