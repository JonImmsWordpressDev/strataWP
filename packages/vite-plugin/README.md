# @stratawp/vite-plugin

Vite plugin for WordPress theme development with StrataWP.

## Features

- ⚡ **Lightning Fast HMR** - Hot module replacement for JS, CSS, and PHP files
- 🧩 **Block Auto-Discovery** - Automatically finds and registers Gutenberg blocks
- 📦 **WordPress Asset Manifest** - Proper dependency management for WordPress
- 🎨 **Optimized Builds** - WordPress-friendly asset structure
- 🔄 **PHP File Watching** - See template changes without manual refresh

## Installation

```bash
pnpm add -D @stratawp/vite-plugin
```

## Usage

### Basic Setup

```typescript
// vite.config.ts
import { defineConfig } from 'vite'
import { strataWP } from '@stratawp/vite-plugin'

export default defineConfig({
  plugins: [
    strataWP({
      blocks: {
        dir: 'src/blocks',
        autoRegister: true,
      },
      phpHmr: {
        enabled: true,
        watch: ['**/*.php', 'theme.json'],
      },
    }),
  ],
})
```

### Options

The full list of exports and options, with the deprecated ones, is the [API reference](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/api/vite-plugin.md).

#### Block Options

```typescript
{
  blocks: {
    dir: 'src/blocks',        // Block directory
    autoRegister: true,       // Auto-register in WordPress
    namespace: 'stratawp',    // Block namespace
  }
}
```

#### PHP HMR Options

```typescript
{
  phpHmr: {
    enabled: true,                           // Enable PHP watching
    watch: ['**/*.php', 'theme.json'],      // Patterns to watch
    debounce: 100,                          // Debounce delay (ms)
  }
}
```

#### Dev Server Options

```typescript
{
  devServer: {
    url: 'http://localhost:3000',          // URL the browser loads dev assets from
    hotFile: 'dist/hot',                   // Path from the Vite root (core reads dist/hot)
  }
}
```

Both are optional. `url` defaults to Vite's `server.origin` when your config sets one, then `localhost` and the port the server listens on, so `stratawp dev --port 4000` and Vite's move to the next free port both work. When the config sets no `server.origin`, the plugin sets it to that same URL, so `url()` assets in CSS load from the dev server rather than the WordPress site. Leave `server.origin` out of `vite.config.ts` unless you need it: a fixed `origin` such as `http://localhost:3000` pins the port, and the plugin warns when the server ends up on another one.

Under Docker, the hot file only carries a URL for the browser: WordPress in a container (wp-env, for example) with Vite on your machine needs nothing extra, since the browser on your machine reaches `localhost`. Set `url` when the browser reaches Vite by another name than `localhost`, for example Vite running in a container or a VM:

```typescript
strataWP({
  devServer: { url: 'http://host.docker.internal:3000' },
})
// and in the Vite config: server: { host: '0.0.0.0', port: 3000, strictPort: true }
```

Keep `strictPort: true` with a fixed `url`, so Vite fails instead of moving to a port the URL does not name.

#### Design Token Options

Off by default. When enabled, the build reads `theme.json` and writes `tokens.json` and `tokens.css` to the build output, so a decoupled (headless) frontend can use the theme's palette, gradients, font families, font sizes, spacing sizes and layout widths without copying them by hand.

```typescript
{
  tokens: true,                             // dist/tokens.json + dist/tokens.css
  // or
  tokens: {
    themeJson: 'theme.json',                // Path from the Vite root
    outDir: 'tokens',                       // Subfolder of the build output
  }
}
```

`tokens.css` uses WordPress's own variable names, so block markup and frontend components resolve the same values:

```css
:root {
  --wp--preset--color--primary: #0000ff;
  --wp--preset--font-size--large: 24px;
  --wp--preset--spacing--small: clamp(30px, 4vw, 40px);
  --wp--style--global--content-size: 640px;
  --wp--style--global--wide-size: 1200px;
}
```

Only the theme's own presets are included, not WordPress's defaults. Font sizes use their `size` value; a fluid size's `min` / `max` are listed in `tokens.json` but WordPress's computed `clamp()` is not reproduced.

##### Generating theme.json from design tokens

`tokens.source` goes the other way: W3C Design Tokens (DTCG) files in `tokens/` generate theme.json's palette, gradients, shadows, font sizes, font families and spacing sizes before each build and dev start, and again in dev when a token file changes. Only those six preset lists are rewritten; every other theme.json key keeps its exact bytes. Contrast pairs below WCAG AA (declared, or implied by theme.json `styles`) and slugs that WordPress would drop (they match a core default while that section's defaults are on) are printed as warnings, and a broken token file fails the build. In CI (`CI` set), contrast below AA fails the build too, unless `STRATAWP_CONTRAST=warn` is set.

```typescript
{
  tokens: { source: true },                 // read tokens/, then write dist/tokens.json + tokens.css
  // or
  tokens: { source: 'design-tokens', enabled: false },  // generate theme.json only
}
```

The token format, the `$extensions["org.wordpress"]` data (fluid sizes, `clamp()` sizes, font faces, contrast pairs) and the matching `stratawp tokens` command are documented in [docs/design-tokens.md](../../docs/design-tokens.md). The basic example theme uses it.

#### Performance Budgets

Every production build (`vite build`) prints what the theme sends to the front end, gzip-compressed:

```
Front-end sizes (gzip):
main js           1.84 kB  budget 2.00 kB
main css          3.20 kB  budget 3.50 kB
blocks/hero         468 B  budget 550 B
```

`performance.budgets` sets limits for those sizes, in bytes. Off by default; set only the ones you want checked.

```typescript
{
  performance: {
    budgets: {
      js: 2000,      // The main entry chunk plus the chunks it imports statically
      css: 3500,     // The CSS those chunks carry
      blocks: 550,   // Each block: its front-end scripts and styles together
    },
  }
}
```

`js` and `css` leave out the `editor` entry and dynamic imports. `blocks` is a limit for each `dist/blocks/<name>` on its own: the `script`, `viewScript`, `viewScriptModule`, `style` and `viewStyle` files its `block.json` names, not the editor script or editor style.

A size over its budget is printed as a warning. In CI (`CI` set) it fails the build, unless `STRATAWP_BUDGETS=warn` is set. `STRATAWP_BUDGETS=error` fails the build outside CI too. The dev server measures nothing.

#### Block Attribute Types for a Headless Frontend

Off by default. `blocks.exportTypes` writes one `block-attributes.d.ts` to the build output with every block's attribute interface (the same types as each block's `block-attributes.ts`) and a `BlockAttributesMap` keyed by block name. Pair it with the core `Headless` component, which exposes parsed blocks over REST, and `createBlockGuard()` from `@stratawp/headless`.

```typescript
{
  blocks: {
    exportTypes: true,                      // dist/block-attributes.d.ts
    // or
    exportTypes: 'types',                   // dist/types/block-attributes.d.ts
  }
}
```

## How It Works

### Block Auto-Discovery

The plugin scans your `src/blocks` directory for `block.json` files and automatically:

1. Discovers all blocks
2. Generates PHP registration code
3. Watches for changes during development
4. Rebuilds on block.json modifications

### PHP Hot Reload

When you modify PHP template files:

1. Plugin detects the change
2. Sends reload signal to browser
3. Page refreshes automatically
4. Preserves development state where possible

### Dev Server Detection

While `vite` serves, the plugin writes the dev-server URL to `dist/hot` and deletes it when the server stops. StrataWP core's `Assets` component reads that file, only when `WP_ENVIRONMENT_TYPE` is `local`, and then loads the Vite client and `src/js/main.ts` from the dev server instead of the built entries and their CSS. WordPress makes no HTTP request to find the dev server, so pages do not wait when it is not running, and it works when PHP runs in a container that cannot reach the host's `localhost`.

The scaffolded `vite.config.ts` binds the dev server to `localhost`. To reach it from another device or a container, set `server.host: '0.0.0.0'` or run `pnpm dev --host`.

### Asset Manifest

The plugin turns on Vite's native manifest (`build.manifest`), written to `dist/.vite/manifest.json`. StrataWP core reads it to enqueue each entry's hashed script and its CSS. Block scripts and styles are enqueued from each compiled `block.json` and its `*.asset.php`, not from the manifest.

## Examples

See the `examples/` directory in the StrataWP repository for complete working examples.

## License

GPL-3.0-or-later
