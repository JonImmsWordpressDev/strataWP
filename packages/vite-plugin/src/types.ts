/**
 * StrataWP Plugin Options
 */
export interface StrataWPPluginOptions {
  /**
   * Block discovery and registration options
   */
  blocks?: BlockOptions

  /**
   * Ignored. The plugin always enables Vite's native manifest
   * (`dist/.vite/manifest.json`), which is what core reads.
   * @deprecated Remove it from your config; it will be dropped in a later release.
   */
  manifest?: ManifestOptions

  /**
   * PHP hot module replacement options
   */
  phpHmr?: PhpHmrOptions

  /**
   * Asset handling options
   */
  assets?: AssetOptions

  /**
   * Design system integration options
   */
  designSystem?: DesignSystemOptions

  /**
   * Performance optimization options
   */
  performance?: PerformanceOptions

  /**
   * Update notification options for dev server
   */
  updateNotification?: UpdateNotificationOptions

  /**
   * Write theme.json design tokens to tokens.json and tokens.css at build,
   * for decoupled frontends
   * @default false
   */
  tokens?: boolean | TokensOptions

  /**
   * Dev-server hot file: while `vite` serves, the plugin writes the dev-server
   * URL to `dist/hot`, which StrataWP core reads to load the theme from Vite
   */
  devServer?: DevServerOptions
}

/**
 * Dev-server hot file options
 */
export interface DevServerOptions {
  /**
   * The URL the browser should load dev assets from. Set it when the browser
   * reaches Vite at a different address than Vite reports, for example under
   * Docker. Defaults to Vite's `server.origin`, then its first local URL.
   */
  url?: string

  /**
   * Hot file path, relative to the Vite root. Core reads `dist/hot`.
   * @default '<build.outDir>/hot'
   */
  hotFile?: string
}

/**
 * Design Tokens Options
 */
export interface TokensOptions {
  /**
   * Enable token output (an options object enables it unless this is false)
   * @default true
   */
  enabled?: boolean

  /**
   * Path to theme.json, relative to the Vite root
   * @default 'theme.json'
   */
  themeJson?: string

  /**
   * Subdirectory of the build output to write tokens.json and tokens.css to
   * @default '' (the build output root, e.g. dist/)
   */
  outDir?: string

  /**
   * Generate theme.json's palette, font sizes, font families and spacing sizes from
   * W3C DTCG token files before each build and dev start (and on change in dev).
   * `true` reads `tokens/`; a string names the folder, relative to the Vite root.
   * Runs whether or not `enabled` is false, which only turns off tokens.json/tokens.css.
   * @default false
   */
  source?: boolean | string
}

/**
 * Update Notification Options
 */
export interface UpdateNotificationOptions {
  /**
   * Enable update notifications in dev server
   * @default true
   */
  enabled?: boolean
}

/**
 * Block Options
 */
export interface BlockOptions {
  /**
   * Directory to search for blocks
   * @default 'src/blocks'
   */
  dir?: string

  /**
   * Auto-register blocks in WordPress
   * @default true
   */
  autoRegister?: boolean

  /**
   * Block namespace
   * @default 'stratawp'
   */
  namespace?: string

  /**
   * Pattern to match block directories
   * @default '* /block.json'
   */
  pattern?: string

  /**
   * Write one `block-attributes.d.ts` to the build output with every block's
   * attribute interface and a `BlockAttributesMap` keyed by block name, so a
   * headless frontend can type the `blocks` REST field. Pass a string to
   * choose a subdirectory of the output dir.
   * @default false
   */
  exportTypes?: boolean | string

  /**
   * The theme's block-editor script entry, compiled to `dist/editor/editor.js`
   * (with `editor.asset.php`) as a classic script with `@wordpress/*` and React
   * read from WordPress's globals. Skipped when the file does not exist; pass
   * `false` to turn it off.
   * @default 'src/js/editor.ts'
   */
  editorScript?: string | false
}

/**
 * Manifest Options
 * @deprecated Ignored; see `StrataWPPluginOptions.manifest`.
 */
export interface ManifestOptions {
  /**
   * Enable manifest generation
   * @default true
   */
  enabled?: boolean

  /**
   * Output path for manifest
   * @default 'dist/.vite/manifest.json'
   */
  output?: string

  /**
   * Include WordPress-specific metadata
   * @default true
   */
  wordpress?: boolean
}

/**
 * PHP HMR Options
 */
export interface PhpHmrOptions {
  /**
   * Enable PHP file watching
   * @default true
   */
  enabled?: boolean

  /**
   * File patterns to watch
   * @default ['** /*.php', 'theme.json']
   */
  watch?: string[]

  /**
   * Debounce delay in ms
   * @default 100
   */
  debounce?: number
}

/**
 * Asset Options
 */
export interface AssetOptions {
  /**
   * Public directory for assets
   * @default 'dist'
   */
  publicDir?: string

  /**
   * WordPress assets URL
   */
  baseUrl?: string
}

/**
 * Block Metadata (from block.json)
 */
export interface BlockMetadata {
  apiVersion?: number
  name: string
  title: string
  category: string
  icon?: string
  description?: string
  keywords?: string[]
  attributes?: Record<string, unknown>
  supports?: Record<string, unknown>
  editorScript?: string
  editorStyle?: string
  script?: string
  style?: string
  render?: string
}

/**
 * WordPress Asset Manifest Entry
 * @deprecated Belonged to the removed custom manifest; core reads Vite's native manifest.
 */
export interface ManifestEntry {
  file: string
  src?: string
  isEntry?: boolean
  css?: string[]
  assets?: string[]
  dependencies?: string[]
  version?: string
}

/**
 * WordPress Asset Manifest
 * @deprecated Belonged to the removed custom manifest; core reads Vite's native manifest.
 */
export interface WordPressManifest {
  [key: string]: ManifestEntry
}

/**
 * Design System Options
 */
export interface DesignSystemOptions {
  /**
   * Enable design system integration
   * @default false
   */
  enabled?: boolean

  /**
   * CSS framework to use
   * @default 'none'
   */
  framework?: 'none' | 'tailwind' | 'unocss'

  /**
   * Path to framework config file
   */
  configPath?: string

  /**
   * Enable WordPress preset integration
   * Maps theme.json values to framework
   * @default true
   */
  wordpressPresets?: boolean

  /**
   * Custom theme configuration
   */
  theme?: Record<string, unknown>
}

/**
 * Performance Options
 */
export interface PerformanceOptions {
  /**
   * Ignored, with a build warning. The in-plugin extractor never worked and was removed.
   * @deprecated Remove it from your config; it will be dropped in a later release.
   */
  criticalCSS?: boolean | CriticalCSSOptions

  /**
   * Build-time image optimization (sharp + webp + svgo)
   * @default true
   */
  images?: boolean | ImageOptions

  /**
   * Size limits for what a production build sends to the front end, in bytes,
   * gzip-compressed. The build always prints the sizes; a size over its budget
   * is a warning, and fails the build in CI unless `STRATAWP_BUDGETS=warn`.
   * @default undefined (nothing is enforced)
   */
  budgets?: PerformanceBudgets
}

/**
 * Performance Budgets, in gzip bytes
 */
export interface PerformanceBudgets {
  /**
   * The `main` entry chunk plus the chunks it imports statically. The `editor`
   * entry and dynamic imports are not counted.
   */
  js?: number

  /**
   * The CSS files the `main` entry and its static imports carry.
   */
  css?: number

  /**
   * Per block: the front-end scripts and styles of each `dist/blocks/<name>`
   * (`script`, `viewScript`, `viewScriptModule`, `style`, `viewStyle`), not the
   * editor script or editor style.
   */
  blocks?: number
}

/**
 * Critical CSS Options
 * @deprecated Ignored; see `PerformanceOptions.criticalCSS`.
 */
export interface CriticalCSSOptions {
  /**
   * Enable critical CSS extraction
   * @default true
   */
  enabled?: boolean

  /**
   * Templates to process (without .html extension)
   * @default ['index', 'single', 'page', 'archive']
   */
  templates?: string[]

  /**
   * Viewport dimensions for extraction
   * @default { width: 1300, height: 900 }
   */
  dimensions?: {
    width: number
    height: number
  }

  /**
   * Inline critical CSS in HTML
   * @default true
   */
  inline?: boolean

  /**
   * Output path for critical CSS files
   * @default 'dist/critical'
   */
  output?: string

  /**
   * Minimum size in bytes to extract
   * @default 0
   */
  minSize?: number
}

/**
 * Lazy Loading Options
 */
export interface LazyLoadingOptions {
  /**
   * Enable lazy loading
   * @default true
   */
  enabled?: boolean

  /**
   * Image lazy loading strategy
   * @default 'native'
   */
  images?: 'native' | 'intersection-observer' | 'none'

  /**
   * Enable CSS lazy loading
   * @default true
   */
  css?: boolean

  /**
   * Enable chunk lazy loading
   * @default true
   */
  chunks?: boolean

  /**
   * Placeholder type for images
   * @default 'none'
   */
  placeholder?: 'blur' | 'color' | 'none'
}

/**
 * Image Pipeline Options
 */
export interface ImageOptions {
  /**
   * Enable the build-time image pipeline
   * @default true
   */
  enabled?: boolean

  /**
   * Source images directory (relative to project root)
   * @default 'src/images'
   */
  src?: string

  /**
   * Output directory (relative to project root)
   * @default 'dist/images'
   */
  dest?: string

  /**
   * Emit sibling .webp for jpg/png. Kept for backwards compatibility:
   * `false` removes 'webp' from `formats`.
   * @default true
   */
  webp?: boolean

  /**
   * Sibling formats emitted next to jpg/png sources.
   * @default ['avif', 'webp']
   */
  formats?: Array<'avif' | 'webp'>

  /**
   * Widths (px) of the narrower copies written next to each jpg/png, in the
   * original format and every sibling format, named `<name>-<width>w.<ext>`
   * (`hero-640w.avif`). Only widths below the image's own width are
   * written. Core's `strata_picture()` and the `core/image` filter list them
   * in `srcset` with `w` descriptors. `false` writes none.
   * @default [320, 640, 960, 1280, 1920]
   */
  widths?: number[] | false

  /**
   * Per-format quality (0-100)
   */
  quality?: {
    jpeg?: number
    png?: number
    avif?: number
    webp?: number
  }
}

/**
 * Preload Options
 */
export interface PreloadOptions {
  /**
   * Enable asset preloading
   * @default true
   */
  enabled?: boolean

  /**
   * Asset types to preload
   * @default ['fonts', 'critical-css']
   */
  assets?: Array<'fonts' | 'critical-css' | 'critical-js' | 'images'>

  /**
   * Preload strategy
   * @default 'link-tag'
   */
  strategy?: 'link-tag' | 'http2-push'
}
