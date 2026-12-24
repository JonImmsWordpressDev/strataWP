import { authorOrPlaceholder, contributorSlug } from './utils/author.js'

/**
 * Static files for the minimal template, kept out of create.ts (which runs
 * its CLI on import) so they can be tested.
 */
export function buildMinimalThemeJson(): Record<string, unknown> {
  return {
    $schema: 'https://schemas.wp.org/trunk/theme.json',
    version: 3,
    settings: {
      appearanceTools: true,
      layout: {
        contentSize: '800px',
        wideSize: '1200px',
      },
      typography: {
        fontFamilies: [
          { slug: 'system-font', name: 'System Font', fontFamily: 'system-ui, sans-serif' },
        ],
      },
    },
    styles: {
      typography: {
        fontFamily: 'var:preset|font-family|system-font',
      },
    },
  }
}

export function buildMinimalMainCss(name: string): string {
  return `/* Main stylesheet for ${name} */\n`
}

// The templates' wp:template-part already renders the header and footer
// landmarks, so the parts' outer group carries no tagName.
export function buildMinimalHeaderPart(): string {
  return `<!-- wp:group {"style":{"spacing":{"padding":{"top":"2rem","bottom":"2rem"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group" style="padding-top:2rem;padding-bottom:2rem">
    <!-- wp:group {"layout":{"type":"flex","flexWrap":"nowrap","justifyContent":"space-between"}} -->
    <div class="wp-block-group">
        <!-- wp:group {"style":{"spacing":{"blockGap":"0.5rem"}},"layout":{"type":"flex","flexWrap":"nowrap","verticalAlignment":"center"}} -->
        <div class="wp-block-group">
            <!-- wp:site-logo {"width":48} /-->
            <!-- wp:site-title /-->
        </div>
        <!-- /wp:group -->
        <!-- wp:navigation /-->
    </div>
    <!-- /wp:group -->
</div>
<!-- /wp:group -->`
}

export function buildMinimalFooterPart(): string {
  return `<!-- wp:group {"style":{"spacing":{"padding":{"top":"2rem","bottom":"2rem"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group" style="padding-top:2rem;padding-bottom:2rem">
    <!-- wp:group {"layout":{"type":"flex","flexWrap":"nowrap","justifyContent":"center"}} -->
    <div class="wp-block-group">
        <!-- wp:paragraph -->
        <p>Built with StrataWP</p>
        <!-- /wp:paragraph -->
    </div>
    <!-- /wp:group -->
</div>
<!-- /wp:group -->`
}

export function buildMinimalIndexTemplate(): string {
  return `<!-- wp:template-part {"slug":"header","tagName":"header","lock":{"move":true,"remove":true}} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- wp:query {"queryId":0,"query":{"perPage":10,"pages":0,"offset":0,"postType":"post","order":"desc","orderBy":"date","author":"","search":"","exclude":[],"sticky":"","inherit":true}} -->
    <div class="wp-block-query">
        <!-- wp:post-template -->
            <!-- wp:post-title {"isLink":true} /-->
            <!-- wp:post-date /-->
            <!-- wp:post-excerpt /-->
        <!-- /wp:post-template -->

        <!-- wp:query-pagination -->
            <!-- wp:query-pagination-previous /-->
            <!-- wp:query-pagination-numbers /-->
            <!-- wp:query-pagination-next /-->
        <!-- /wp:query-pagination -->

        <!-- wp:query-no-results -->
            <!-- wp:paragraph -->
            <p>No posts found.</p>
            <!-- /wp:paragraph -->
        <!-- /wp:query-no-results -->
    </div>
    <!-- /wp:query -->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","tagName":"footer","lock":{"move":true,"remove":true}} /-->`
}

export function buildMinimalSingleTemplate(): string {
  return `<!-- wp:template-part {"slug":"header","tagName":"header","lock":{"move":true,"remove":true}} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- wp:post-title {"lock":{"move":true,"remove":true}} /-->
    <!-- wp:post-featured-image /-->
    <!-- wp:post-content {"lock":{"move":true,"remove":true}} /-->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","tagName":"footer","lock":{"move":true,"remove":true}} /-->`
}

export function buildMinimalPageTemplate(): string {
  return `<!-- wp:template-part {"slug":"header","tagName":"header","lock":{"move":true,"remove":true}} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- wp:post-title {"lock":{"move":true,"remove":true}} /-->
    <!-- wp:post-content {"lock":{"move":true,"remove":true}} /-->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","tagName":"footer","lock":{"move":true,"remove":true}} /-->`
}

/**
 * pnpm-workspace.yaml for every scaffolded theme. pnpm 10 and later skip
 * dependency build scripts that are not approved, and pnpm 11 and later fail
 * the install over them, so the theme approves the ones its toolchain and
 * `@stratawp/cli` need and denies the optional ones: `allowBuilds` for
 * pnpm 11+, `onlyBuiltDependencies` for pnpm 10. pnpm 9 and
 * 10 need `packages` in the file. The bundled templates ship the same file.
 */
export function buildPnpmWorkspaceYaml(): string {
  return `# pnpm settings for this theme (it is not a monorepo).
packages:
  - '.'
# Install scripts pnpm may run. better-sqlite3 comes with @stratawp/cli;
# ssh2 and cpu-features are optional native add-ons ssh2 does without.
allowBuilds:
  '@parcel/watcher': true
  better-sqlite3: true
  cpu-features: false
  esbuild: true
  sharp: true
  ssh2: false
onlyBuiltDependencies:
  - '@parcel/watcher'
  - better-sqlite3
  - esbuild
  - sharp
# @types/wordpress__block-editor 11 asks for @types/wordpress__blocks "*", which
# would resolve to the 15.x stub; keep it on the types for @wordpress/blocks 12.
overrides:
  '@types/wordpress__blocks': ^12.5.18
  # Build and test tools that still ask for versions with known advisories;
  # these are the fixed ones.
  'vitest>tinypool': ^2.1.2
  'svgo>css-select': ^7.0.0
  'svgo>css-what': ^8.1.0
`
}

/** The minimal template's `vite.config.ts`. */
export function buildMinimalViteConfig(slug: string, cssFramework: string): string {
  return `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
${cssFramework === 'unocss' ? "import UnoCSS from '@unocss/vite'\n" : ''}import { strataWP } from '@stratawp/vite-plugin'

export default defineConfig({
  plugins: [
    react(),${cssFramework === 'unocss' ? '\n    UnoCSS(),' : ''}
    strataWP({
      blocks: {
        dir: 'src/blocks',
        autoRegister: true,
        namespace: '${slug}',
      },
      ${
        cssFramework !== 'vanilla'
          ? `designSystem: {
        enabled: true,
        framework: '${cssFramework}',
        wordpressPresets: true,
      },`
          : ''
      }
      phpHmr: {
        enabled: true,
        watch: ['**/*.php', 'theme.json', 'templates/**/*'],
      },
    }),
  ],
  build: {
    rollupOptions: {
      input: {
        main: './src/js/main.ts',
        editor: './src/js/editor.ts',
      },
    },
  },
})`
}

export interface MinimalThemeInfo {
  name: string
  slug: string
  description: string
  author: string
}

// The versions the bundled templates declare (minimal-scaffold.test.ts compares them).
const VERSION_HEADERS = `Requires at least: 6.7
Tested up to: 7.1
Requires PHP: 8.1`

const LICENSE_HEADERS = `License: GPL-3.0-or-later
License URI: https://www.gnu.org/licenses/gpl-3.0.html`

export function buildMinimalStyleCss(theme: MinimalThemeInfo): string {
  return `/*
Theme Name: ${theme.name}
Theme URI: https://example.com
Author: ${authorOrPlaceholder(theme.author)}
Description: ${theme.description}
Version: 1.0.0
${VERSION_HEADERS}
${LICENSE_HEADERS}
Text Domain: ${theme.slug}

Built with ⚡ StrataWP
*/`
}

/** The WordPress.org readme.txt. */
export function buildMinimalReadmeTxt(theme: MinimalThemeInfo): string {
  return `=== ${theme.name} ===
Contributors: ${contributorSlug(theme.author)}
${VERSION_HEADERS}
${LICENSE_HEADERS}

${theme.description}

== Description ==

${theme.description}

== Changelog ==

= 1.0.0 =
* Initial release.

== Copyright ==

${theme.name} is distributed under the terms of the GNU GPL v3 or later.
`
}
