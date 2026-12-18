import type { Plugin, ResolvedConfig } from 'vite'
import { strataWPBlocks } from './plugins/blocks'
import { strataWPPhpHmr } from './plugins/php-hmr'
import { strataWPAssets } from './plugins/assets'
import { strataWPDesignSystem } from './plugins/design-system'
import { strataWPPerformance } from './plugins/performance'
import { strataWPTokens } from './plugins/tokens'
import { strataWPHotFile } from './plugins/hot-file'
import { strataWPDevServerSecurity } from './plugins/dev-server-security'
import { strataWPTokenSource } from './plugins/tokens-source'
import path from 'node:path'
import { checkForUpdatesAsync } from './utils/update-checker'
import { WORDPRESS_OPTIMIZE_DEPS, resolvableDependencies } from './utils/optimize-deps'
import type { StrataWPPluginOptions } from './types'

/**
 * StrataWP Vite Plugin
 *
 * Provides WordPress-specific build optimizations and development features:
 * - Block auto-discovery and registration
 * - Vite's native manifest (dist/.vite/manifest.json), which core reads
 * - PHP file watching with HMR
 * - dist/hot with the dev-server URL while `vite` serves, read by core
 * - WordPress-compatible asset URLs
 */
export function strataWP(options: StrataWPPluginOptions = {}): Plugin[] {
  const {
    blocks = {
      dir: 'src/blocks',
      autoRegister: true,
    },
    phpHmr = {
      enabled: true,
      watch: ['**/*.php', 'theme.json'],
    },
    assets = {
      publicDir: 'dist',
    },
    designSystem = {
      enabled: false,
      framework: 'none',
    },
    performance = {
      images: true,
    },
    tokens = false,
    devServer = {},
  } = options

  const plugins: Plugin[] = [
    strataWPCore(options),
    strataWPBlocks(blocks),
    strataWPPhpHmr(phpHmr),
    strataWPAssets(assets),
    strataWPHotFile(devServer),
    strataWPDevServerSecurity(),
  ]

  // Add design system plugin if enabled
  if (designSystem.enabled) {
    plugins.push(strataWPDesignSystem(designSystem))
  }

  // Add performance plugins
  plugins.push(...strataWPPerformance(performance))

  if (typeof tokens === 'object' && tokens.source) {
    plugins.push(
      strataWPTokenSource({
        dir: typeof tokens.source === 'string' ? tokens.source : 'tokens',
        themeJson: tokens.themeJson ?? 'theme.json',
      })
    )
  }

  if (tokens) {
    plugins.push(strataWPTokens(tokens))
  }

  return plugins
}

/**
 * Core StrataWP plugin
 */
function strataWPCore(_options: StrataWPPluginOptions): Plugin {
  let config: ResolvedConfig

  return {
    name: 'stratawp',

    config(userConfig) {
      return {
        // WordPress-friendly build config
        build: {
          manifest: true,
          rollupOptions: {
            output: {
              entryFileNames: 'js/[name].[hash].js',
              chunkFileNames: 'js/[name].[hash].js',
              assetFileNames: (assetInfo) => {
                const name = assetInfo.name || ''
                if (/\.(css)$/.test(name)) {
                  return 'css/[name].[hash][extname]'
                }
                if (/\.(png|jpe?g|svg|gif|webp|avif)$/.test(name)) {
                  return 'images/[name].[hash][extname]'
                }
                if (/\.(woff2?|eot|ttf|otf)$/.test(name)) {
                  return 'fonts/[name].[hash][extname]'
                }
                return 'assets/[name].[hash][extname]'
              },
              manualChunks: (id: string) => {
                if (id.includes('@wordpress/')) {
                  return 'wordpress'
                }
                if (id.includes('node_modules')) {
                  return 'vendor'
                }
              },
            },
          },
        },

        // Pre-bundle the WordPress packages the theme installs. Listing one it
        // does not install makes the dev server warn "Failed to resolve dependency".
        optimizeDeps: {
          include: resolvableDependencies(
            path.resolve(userConfig.root ?? process.cwd()),
            WORDPRESS_OPTIMIZE_DEPS
          ),
        },
      }
    },

    configResolved(resolvedConfig) {
      config = resolvedConfig
    },

    configureServer(server) {
      // Log WordPress-specific info
      server.httpServer?.once('listening', () => {
        setTimeout(() => {
          const { logger, root } = config
          logger.info('\n  ⚡ StrataWP Dev Server Ready!\n')
          logger.info('  WordPress integration active')
          logger.info('  Block auto-discovery enabled')
          logger.info('  PHP HMR watching for changes\n')

          // Check for updates (non-blocking)
          if (_options.updateNotification?.enabled !== false) {
            checkForUpdatesAsync(logger, root)
          }
        }, 100)
      })
    },
  }
}

export * from './types'
export {
  strataWPBlocks,
  strataWPPhpHmr,
  strataWPAssets,
  strataWPDesignSystem,
  strataWPPerformance,
  strataWPTokens,
  strataWPHotFile,
  strataWPTokenSource,
}
export { resolveDevServerUrl } from './plugins/hot-file'
export { LOCAL_DEV_ORIGIN } from './plugins/dev-server-security'
export { themeJsonToTokens, tokensToCss } from './plugins/tokens'
export type { DesignTokens } from './plugins/tokens'
export { strataWPTailwindPreset } from './integrations/tailwind-preset'
export { strataWPUnoPreset } from './integrations/unocss-preset'
export { generateBlockAttributeTypes, generateBlockTypesBundle } from './plugins/block-types'
export type {
  BlockJsonInput,
  BlockAttributeSchema,
  GeneratedBlockTypes,
} from './plugins/block-types'
