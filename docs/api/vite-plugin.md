# @stratawp/vite-plugin API

Everything the package exports, and every option `strataWP()` takes. This is the public API that 1.0 keeps stable: an export or option not listed here is not part of it. `packages/vite-plugin/test/public-api.test.ts` fails when the package exports a name this page does not mention, or stops exporting one it does.

```ts
import { defineConfig } from 'vite'
import { strataWP } from '@stratawp/vite-plugin'

export default defineConfig({
  plugins: [strataWP({ tokens: { source: true } })],
})
```

## Functions and values

| Export                                   | Kind     | What it is                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `strataWP(options?)`                     | function | The plugin. Returns the array of Vite plugins for a StrataWP theme; pass it to `plugins`. Takes `StrataWPPluginOptions` (below).                                                                                                                                                                                          |
| `LOCAL_DEV_ORIGIN`                       | `RegExp` | The origins a local WordPress site is served from (localhost and `*.localhost`, `*.local`, `*.test`, `*.ddev.site`, `*.lndo.site`, loopback, any port). The plugin uses it as `server.cors` when the theme sets none; use it to add another origin: `server.cors: { origin: [LOCAL_DEV_ORIGIN, 'https://my-site.dev'] }`. |
| `themeJsonToTokens(themeJson)`           | function | Reads a parsed `theme.json` and returns its presets as `DesignTokens`.                                                                                                                                                                                                                                                    |
| `tokensToCss(tokens)`                    | function | Renders `DesignTokens` as `--wp--preset--*` custom properties, the CSS the `tokens` option writes to `tokens.css`.                                                                                                                                                                                                        |
| `generateBlockAttributeTypes(blockJson)` | function | Returns `GeneratedBlockTypes`: the `block-attributes.ts` source (an attribute interface) for one block.json.                                                                                                                                                                                                              |
| `generateBlockTypesBundle(blocks)`       | function | Returns the source of one `block-attributes.d.ts` for many blocks, with a `BlockAttributesMap` keyed by block name (what `blocks.exportTypes` writes).                                                                                                                                                                    |
| `strataWPTailwindPreset`                 | object   | A Tailwind CSS preset mapping WordPress preset variables. `stratawp design-system:setup` writes a config that uses it.                                                                                                                                                                                                    |
| `strataWPUnoPreset`                      | object   | The same for UnoCSS.                                                                                                                                                                                                                                                                                                      |

### Deprecated

These still work, and print a Node `DeprecationWarning` (code `STRATAWP_VITE_PLUGIN_DEPRECATED`) the first time each is called. They will be removed in a future major release. `strataWP()` adds every one of these plugins itself, configured by its options, so a theme never needs to call them.

| Export                           | Use instead                                                             |
| -------------------------------- | ----------------------------------------------------------------------- |
| `strataWPBlocks(options?)`       | `strataWP({ blocks })`                                                  |
| `strataWPPhpHmr(options?)`       | `strataWP({ phpHmr })`                                                  |
| `strataWPAssets(options?)`       | `strataWP({ assets })`                                                  |
| `strataWPDesignSystem(options?)` | `strataWP({ designSystem })`                                            |
| `strataWPPerformance(options?)`  | `strataWP({ performance })`                                             |
| `strataWPTokens(options?)`       | `strataWP({ tokens })`                                                  |
| `strataWPHotFile(options?)`      | `strataWP({ devServer })`                                               |
| `strataWPTokenSource(options)`   | `strataWP({ tokens: { source: true } })`                                |
| `resolveDevServerUrl(input)`     | `strataWP({ devServer: { url } })`; the URL is internal to the hot file |

## Options

`strataWP(options)` takes one `StrataWPPluginOptions` object. Every key is optional.

| Option               | Type                        | Default                                                | What it does                                                                                                     |
| -------------------- | --------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `blocks`             | `BlockOptions`              | `{ dir: 'src/blocks', autoRegister: true }`            | Block discovery, builds and `inc/blocks-generated.php`.                                                          |
| `phpHmr`             | `PhpHmrOptions`             | `{ enabled: true, watch: ['**/*.php', 'theme.json'] }` | Reload the page when watched files (PHP and theme.json by default) change in `vite` dev.                         |
| `assets`             | `AssetOptions`              | `{ publicDir: 'dist' }`                                | Build output for theme assets.                                                                                   |
| `devServer`          | `DevServerOptions`          | `{}`                                                   | The `dist/hot` file core reads while `vite` serves.                                                              |
| `designSystem`       | `DesignSystemOptions`       | `{ enabled: false, framework: 'none' }`                | Tailwind or UnoCSS integration.                                                                                  |
| `performance`        | `PerformanceOptions`        | `{ images: true }`                                     | The build-time image pipeline.                                                                                   |
| `tokens`             | `boolean \| TokensOptions`  | `false`                                                | Write theme.json presets to `tokens.json` and `tokens.css`, and optionally generate theme.json from token files. |
| `updateNotification` | `UpdateNotificationOptions` | `{ enabled: true }`                                    | Check npm for newer `@stratawp/*` packages when the dev server starts.                                           |
| `manifest`           | `ManifestOptions`           |                                                        | Deprecated and ignored: the plugin always writes Vite's manifest (`dist/.vite/manifest.json`), which core reads. |

### `BlockOptions`

| Key            | Type                | Default              | What it does                                                                                                                                         |
| -------------- | ------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dir`          | `string`            | `'src/blocks'`       | Folder searched for `block.json` files.                                                                                                              |
| `autoRegister` | `boolean`           | `true`               | Write `inc/blocks-generated.php`, the list of built block folders core registers.                                                                    |
| `namespace`    | `string`            |                      | Not read: blocks take their namespace from the `name` in their block.json.                                                                           |
| `pattern`      | `string`            | `'**/block.json'`    | Pattern, relative to `dir`, matching block.json files.                                                                                               |
| `exportTypes`  | `boolean \| string` | `false`              | Also write one `block-attributes.d.ts` with every block's attributes for a headless frontend; a string names a subfolder of the output.              |
| `editorScript` | `string \| false`   | `'src/js/editor.ts'` | The block-editor script entry, built to `dist/editor/editor.js` with `editor.asset.php`. Skipped when the file does not exist; `false` turns it off. |

### `PhpHmrOptions`

| Key        | Type       | Default                      | What it does                 |
| ---------- | ---------- | ---------------------------- | ---------------------------- |
| `enabled`  | `boolean`  | `true`                       | Watch files and reload.      |
| `watch`    | `string[]` | `['**/*.php', 'theme.json']` | Patterns to watch.           |
| `debounce` | `number`   | `100`                        | Delay in ms before a reload. |

### `AssetOptions`

| Key         | Type     | Default  | What it does                 |
| ----------- | -------- | -------- | ---------------------------- |
| `publicDir` | `string` | `'dist'` | Public directory for assets. |
| `baseUrl`   | `string` |          | WordPress assets URL.        |

### `DevServerOptions`

| Key       | Type     | Default                                          | What it does                                                                                                                  |
| --------- | -------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `url`     | `string` | Vite's `server.origin`, then its first local URL | The URL the browser loads dev assets from. Set it when the browser reaches Vite at another address, for example under Docker. |
| `hotFile` | `string` | `'<build.outDir>/hot'`                           | Hot file path, relative to the Vite root. Core reads `dist/hot`.                                                              |

### `DesignSystemOptions`

| Key                | Type                               | Default  | What it does                                       |
| ------------------ | ---------------------------------- | -------- | -------------------------------------------------- |
| `enabled`          | `boolean`                          | `false`  | Turn the integration on.                           |
| `framework`        | `'none' \| 'tailwind' \| 'unocss'` | `'none'` | The CSS framework.                                 |
| `configPath`       | `string`                           |          | Not read: the framework finds its own config file. |
| `wordpressPresets` | `boolean`                          | `true`   | Map theme.json values into the framework.          |
| `theme`            | `Record<string, unknown>`          |          | Not read.                                          |

### `PerformanceOptions`

| Key           | Type                            | Default | What it does                                                                   |
| ------------- | ------------------------------- | ------- | ------------------------------------------------------------------------------ |
| `images`      | `boolean \| ImageOptions`       | `true`  | Build-time image optimisation.                                                 |
| `criticalCSS` | `boolean \| CriticalCSSOptions` |         | Deprecated and ignored, with a build warning. Use `stratawp critical` instead. |
| `budgets`     | `PerformanceBudgets`            |         | Size limits for the front-end files of a production build.                     |

### `PerformanceBudgets`

Sizes are bytes, gzip-compressed. A production build always prints the sizes. A size over its budget is a warning, and fails the build when `CI` is set unless `STRATAWP_BUDGETS=warn`.

| Key      | Type     | Default | What it limits                                                                                                                                     |
| -------- | -------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `js`     | `number` |         | The `main` entry chunk plus the chunks it imports statically. Not the `editor` entry, not dynamic imports.                                         |
| `css`    | `number` |         | The CSS files those chunks carry.                                                                                                                  |
| `blocks` | `number` |         | Each `dist/blocks/<name>`: its `script`, `viewScript`, `viewScriptModule`, `style` and `viewStyle` files together, not its editor script or style. |

### `ImageOptions`

| Key       | Type                            | Default                       | What it does                                                                                                                                   |
| --------- | ------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled` | `boolean`                       | `true`                        | Run the image pipeline.                                                                                                                        |
| `src`     | `string`                        | `'src/images'`                | Source folder, relative to the project root.                                                                                                   |
| `dest`    | `string`                        | `'dist/images'`               | Output folder, relative to the project root.                                                                                                   |
| `formats` | `Array<'avif' \| 'webp'>`       | `['avif', 'webp']`            | Sibling formats written next to jpg and png sources.                                                                                           |
| `webp`    | `boolean`                       | `true`                        | Kept for compatibility: `false` removes `'webp'` from `formats`.                                                                               |
| `widths`  | `number[] \| false`             | `[320, 640, 960, 1280, 1920]` | Widths in pixels of the narrower copies, named like `hero-640w.avif`. Only those below the image's own width are written. `false` writes none. |
| `quality` | `{ jpeg?, png?, avif?, webp? }` |                               | Per-format quality, 0 to 100.                                                                                                                  |

### `TokensOptions`

`tokens: true` is the same as `tokens: {}`.

| Key         | Type                | Default                      | What it does                                                                                                                                                                                                                                      |
| ----------- | ------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled`   | `boolean`           | `true`                       | Write `tokens.json` and `tokens.css`. `false` turns only that off.                                                                                                                                                                                |
| `themeJson` | `string`            | `'theme.json'`               | Path to theme.json, relative to the Vite root.                                                                                                                                                                                                    |
| `outDir`    | `string`            | `''` (the build output root) | Subfolder of the build output for the two files.                                                                                                                                                                                                  |
| `source`    | `boolean \| string` | `false`                      | Generate theme.json's presets from W3C DTCG token files before each build and dev start (and on change in dev). `true` reads `tokens/`; a string names the folder. Runs even when `enabled` is `false`. See [design tokens](../design-tokens.md). |

### `UpdateNotificationOptions`

| Key       | Type      | Default | What it does                                  |
| --------- | --------- | ------- | --------------------------------------------- |
| `enabled` | `boolean` | `true`  | Check for updates when the dev server starts. |

## Types

All exported as types only.

| Type                                                                                                                                                                                                 | What it describes                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `StrataWPPluginOptions`                                                                                                                                                                              | The `strataWP()` options above.                                                                          |
| `BlockOptions`, `PhpHmrOptions`, `AssetOptions`, `DevServerOptions`, `DesignSystemOptions`, `PerformanceOptions`, `PerformanceBudgets`, `ImageOptions`, `TokensOptions`, `UpdateNotificationOptions` | Each option object above.                                                                                |
| `BlockMetadata`                                                                                                                                                                                      | The block.json fields the plugin reads.                                                                  |
| `DesignTokens`                                                                                                                                                                                       | What `themeJsonToTokens` returns: `color`, `gradient`, `fontFamily`, `fontSize`, `spacing` and `layout`. |
| `BlockJsonInput`, `BlockAttributeSchema`                                                                                                                                                             | The block.json input of `generateBlockAttributeTypes` and `generateBlockTypesBundle`.                    |
| `GeneratedBlockTypes`                                                                                                                                                                                | What `generateBlockAttributeTypes` returns.                                                              |
| `LazyLoadingOptions`, `PreloadOptions`                                                                                                                                                               | Not read by any option today; kept exported so existing imports keep compiling.                          |
| `ManifestOptions`, `ManifestEntry`, `WordPressManifest`, `CriticalCSSOptions`                                                                                                                        | Deprecated: they describe options that are ignored now.                                                  |
