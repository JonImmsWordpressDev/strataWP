import fs from 'node:fs'
import path from 'node:path'

/**
 * WordPress packages worth pre-bundling for the dev server when a theme
 * installs them. Themes install only some (the bundled templates have no
 * `@wordpress/data`), so the list is filtered with {@link resolvableDependencies}.
 */
export const WORDPRESS_OPTIMIZE_DEPS = [
  '@wordpress/blocks',
  '@wordpress/block-editor',
  '@wordpress/components',
  '@wordpress/data',
  '@wordpress/element',
  '@wordpress/i18n',
] as const

/**
 * The packages in `dependencies` that Node resolution finds from `root`: a
 * `node_modules/<name>/package.json` in `root` or a folder above it. Vite
 * warns "Failed to resolve dependency" for every `optimizeDeps.include`
 * entry it cannot find, so only these are listed.
 */
export function resolvableDependencies(root: string, dependencies: readonly string[]): string[] {
  return dependencies.filter((name) => {
    let dir = path.resolve(root)
    for (;;) {
      if (fs.existsSync(path.join(dir, 'node_modules', name, 'package.json'))) return true
      const parent = path.dirname(dir)
      if (parent === dir) return false
      dir = parent
    }
  })
}
