/**
 * Design System Integration Plugin
 *
 * Integrates Tailwind CSS or UnoCSS with WordPress themes
 */
import type { Plugin, ResolvedConfig } from 'vite'
import type { DesignSystemOptions } from '../types'
import path from 'path'
import fs from 'fs'
import { createRequire as moduleRequireFor } from 'module'
import { pathToFileURL } from 'url'

const POSTCSS_CONFIG_FILES = [
  'postcss.config.js',
  'postcss.config.cjs',
  'postcss.config.mjs',
  'postcss.config.ts',
  'postcss.config.mts',
  'postcss.config.cts',
  '.postcssrc',
  '.postcssrc.json',
  '.postcssrc.js',
  '.postcssrc.cjs',
  '.postcssrc.mjs',
]

export function hasPostcssConfig(root: string): boolean {
  return POSTCSS_CONFIG_FILES.some((file) => fs.existsSync(path.join(root, file)))
}

/**
 * Imports a package installed in the theme (resolved from `root`, not from this
 * plugin, so it works under pnpm's strict node_modules). Null when missing.
 */
async function importFromRoot(root: string, name: string): Promise<any | null> {
  let resolved: string
  try {
    resolved = moduleRequireFor(path.join(root, 'package.json')).resolve(name)
  } catch {
    return null
  }
  const mod = await import(pathToFileURL(resolved).href)
  return mod.default ?? mod
}

/**
 * The PostCSS plugins for the theme's Tailwind: `@tailwindcss/postcss` for
 * Tailwind 4, or `tailwindcss` (plus `autoprefixer` when installed) for
 * Tailwind 3. Null when neither is installed.
 */
export async function loadTailwindPostcssPlugins(root: string): Promise<any[] | null> {
  const tailwind4 = await importFromRoot(root, '@tailwindcss/postcss')
  if (tailwind4) {
    return [tailwind4]
  }

  const tailwind3 = await importFromRoot(root, 'tailwindcss')
  if (!tailwind3) {
    return null
  }
  const autoprefixer = await importFromRoot(root, 'autoprefixer')
  return autoprefixer ? [tailwind3, autoprefixer] : [tailwind3]
}

export function strataWPDesignSystem(options: DesignSystemOptions = {}): Plugin {
  const { enabled = false, framework = 'none', wordpressPresets = true } = options

  if (!enabled || framework === 'none') {
    return {
      name: 'stratawp:design-system',
      apply: () => false,
    }
  }

  let config: ResolvedConfig

  return {
    name: 'stratawp:design-system',

    configResolved(resolvedConfig) {
      config = resolvedConfig
    },

    async config() {
      const root = process.cwd()

      // Check for framework config files
      const tailwindConfig = path.join(root, 'tailwind.config.js')
      const tailwindConfigTs = path.join(root, 'tailwind.config.ts')
      const unoConfig = path.join(root, 'uno.config.ts')

      const hasTailwindConfig = fs.existsSync(tailwindConfig) || fs.existsSync(tailwindConfigTs)
      const hasUnoConfig = fs.existsSync(unoConfig)

      if (framework === 'tailwind' && !hasTailwindConfig) {
        console.warn(
          '⚠️  Tailwind CSS enabled but no config file found. Run: stratawp design-system:setup tailwind'
        )
      }

      if (framework === 'unocss' && !hasUnoConfig) {
        console.warn(
          '⚠️  UnoCSS enabled but no config file found. Run: stratawp design-system:setup unocss'
        )
      }

      // A PostCSS config in the theme (design-system:setup writes one) is loaded
      // by Vite itself; an inline css.postcss would make Vite ignore it.
      if (framework === 'tailwind' && !hasPostcssConfig(root)) {
        const plugins = await loadTailwindPostcssPlugins(root)
        if (plugins) {
          return { css: { postcss: { plugins } } }
        }
        console.warn(
          '⚠️  Tailwind CSS dependencies not found. Run: stratawp design-system:setup tailwind'
        )
      }

      // UnoCSS is added as a separate plugin by the user
      return {}
    },

    configureServer(server) {
      const { logger } = config

      server.httpServer?.once('listening', () => {
        setTimeout(() => {
          if (framework === 'tailwind') {
            logger.info('  🎨 Tailwind CSS integration active')
            if (wordpressPresets) {
              logger.info('  📝 WordPress preset mappings enabled')
            }
          } else if (framework === 'unocss') {
            logger.info('  🎨 UnoCSS integration active')
            if (wordpressPresets) {
              logger.info('  📝 WordPress preset mappings enabled')
            }
          }
        }, 150)
      })
    },

    async transform(code, id) {
      // Inject WordPress CSS variable mappings if needed
      if (
        wordpressPresets &&
        id.endsWith('.css') &&
        (framework === 'tailwind' || framework === 'unocss')
      ) {
        // Check if theme.json exists
        const themeJsonPath = path.join(process.cwd(), 'theme.json')
        if (fs.existsSync(themeJsonPath)) {
          try {
            const themeJson = JSON.parse(fs.readFileSync(themeJsonPath, 'utf-8'))

            // Add CSS custom properties from theme.json
            if (themeJson.settings?.color?.palette) {
              let injectedVars = '\n/* WordPress Color Variables */\n:root {\n'
              themeJson.settings.color.palette.forEach((color: any) => {
                injectedVars += `  --wp--preset--color--${color.slug}: ${color.color};\n`
              })
              injectedVars += '}\n'

              code = injectedVars + code
            }
          } catch {
            // Silently fail if theme.json parsing fails
          }
        }
      }

      return code
    },
  }
}
