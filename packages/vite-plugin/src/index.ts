import type { Plugin, ResolvedConfig } from 'vite'
import { strataWPBlocks as blocksPlugin } from './plugins/blocks'
import { strataWPPhpHmr as phpHmrPlugin } from './plugins/php-hmr'
import { strataWPAssets as assetsPlugin } from './plugins/assets'
import { strataWPDesignSystem as designSystemPlugin } from './plugins/design-system'
import { strataWPPerformance as performancePlugins } from './plugins/performance'
import { strataWPTokens as tokensPlugin } from './plugins/tokens'
import {
  strataWPHotFile as hotFilePlugin,
  resolveDevServerUrl as resolveDevServerUrlImpl,
} from './plugins/hot-file'
import { strataWPDevServerSecurity } from './plugins/dev-server-security'
import { strataWPTokenSource as tokenSourcePlugin } from './plugins/tokens-source'
import path from 'node:path'
import { checkForUpdatesAsync } from './utils/update-checker'
import { deprecate } from './utils/deprecate'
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
    blocksPlugin(blocks),
    phpHmrPlugin(phpHmr),
    assetsPlugin(assets),
    hotFilePlugin(devServer),
    strataWPDevServerSecurity(),
  ]

  // Add design system plugin if enabled
  if (designSystem.enabled) {
    plugins.push(designSystemPlugin(designSystem))
  }

  // Add performance plugins
  plugins.push(...performancePlugins(performance))

  if (typeof tokens === 'object' && tokens.source) {
    plugins.push(
      tokenSourcePlugin({
        dir: typeof tokens.source === 'string' ? tokens.source : 'tokens',
        themeJson: tokens.themeJson ?? 'theme.json',
      })
    )
  }

  if (tokens) {
    plugins.push(tokensPlugin(tokens))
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

const USE_STRATAWP = 'Use strataWP(options) and its options instead; it adds this plugin for you.'

/** @deprecated Use `strataWP({ blocks })`; it adds this plugin. */
export const strataWPBlocks: typeof blocksPlugin = deprecate(
  blocksPlugin,
  'strataWPBlocks',
  USE_STRATAWP
)
/** @deprecated Use `strataWP({ phpHmr })`; it adds this plugin. */
export const strataWPPhpHmr: typeof phpHmrPlugin = deprecate(
  phpHmrPlugin,
  'strataWPPhpHmr',
  USE_STRATAWP
)
/** @deprecated Use `strataWP({ assets })`; it adds this plugin. */
export const strataWPAssets: typeof assetsPlugin = deprecate(
  assetsPlugin,
  'strataWPAssets',
  USE_STRATAWP
)
/** @deprecated Use `strataWP({ designSystem })`; it adds this plugin. */
export const strataWPDesignSystem: typeof designSystemPlugin = deprecate(
  designSystemPlugin,
  'strataWPDesignSystem',
  USE_STRATAWP
)
/** @deprecated Use `strataWP({ performance })`; it adds these plugins. */
export const strataWPPerformance: typeof performancePlugins = deprecate(
  performancePlugins,
  'strataWPPerformance',
  USE_STRATAWP
)
/** @deprecated Use `strataWP({ tokens })`; it adds this plugin. */
export const strataWPTokens: typeof tokensPlugin = deprecate(
  tokensPlugin,
  'strataWPTokens',
  USE_STRATAWP
)
/** @deprecated Use `strataWP({ devServer })`; it adds this plugin. */
export const strataWPHotFile: typeof hotFilePlugin = deprecate(
  hotFilePlugin,
  'strataWPHotFile',
  USE_STRATAWP
)
/** @deprecated Use `strataWP({ tokens: { source: true } })`; it adds this plugin. */
export const strataWPTokenSource: typeof tokenSourcePlugin = deprecate(
  tokenSourcePlugin,
  'strataWPTokenSource',
  USE_STRATAWP
)
/**
 * @deprecated An internal helper of the hot file. Set `strataWP({ devServer: { url } })`
 * to choose the dev-server URL.
 */
export const resolveDevServerUrl: typeof resolveDevServerUrlImpl = deprecate(
  resolveDevServerUrlImpl,
  'resolveDevServerUrl',
  'Set strataWP({ devServer: { url } }) to choose the dev-server URL.'
)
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
