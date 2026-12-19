<div align="center">
  <img src="logo.png" alt="StrataWP Logo" width="200" />

# StrataWP

**Build WordPress block themes with TypeScript, Vite and a CLI.**

[![npm](https://img.shields.io/npm/v/create-stratawp?label=create-stratawp)](https://www.npmjs.com/package/create-stratawp)
[![Packagist](https://img.shields.io/packagist/v/stratawp/core?label=stratawp%2Fcore)](https://packagist.org/packages/stratawp/core)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)

</div>

StrataWP is a framework for WordPress block themes (themes built for the Site Editor). One command creates a theme you can activate straight away. You then write blocks in TypeScript, edit styles and templates with live reload, and ship a production build, all from the `stratawp` command line tool.

**Documentation:** the [StrataWP wiki](https://github.com/JonImmsWordpressDev/strataWP/wiki) has the full guide. This page gets you started.

## Requirements

| Tool                   | Version                                                        |
| ---------------------- | -------------------------------------------------------------- |
| Node.js                | 22.12 or later                                                 |
| pnpm                   | 12 recommended (themes install with 11, but `doctor` wants 12) |
| PHP                    | 8.1 or later                                                   |
| WordPress              | 6.7 or later                                                   |
| A local WordPress site | [Local](https://localwp.com/), MAMP, wp-env or Docker          |
| Composer _(optional)_  | Only to update StrataWP core with `composer update`            |

No pnpm yet? Run `npm install -g pnpm`.

## Quick start

Run these in a projects folder, **not** inside `wp-content/themes`.

**1. Create a theme.**

```bash
npx create-stratawp@latest my-theme
```

Answer the questions. If you are unsure, take the first answer. When it asks to link the theme to WordPress, pick your local site. You should see:

```
✔ Theme created successfully!
...
📦 Next steps:

  cd my-theme
  pnpm dev
```

**2. Start the dev server.**

```bash
cd my-theme
pnpm dev
```

You should see `➜  Local:   http://localhost:3000/` and `⚡ StrataWP Dev Server Ready!`. Leave it running.

**3. Activate the theme.** In WordPress, go to **Appearance → Themes** and activate **my-theme**. Open the site. Edit a file in `src/scss/`, save, and the page updates.

**4. Build for production.**

```bash
pnpm build
```

You should see `✓ built in …` and `✓ Compiled 2 block(s) into dist/blocks`.

The dev server only takes over in a local environment (`WP_ENVIRONMENT_TYPE` set to `local`, which Local and wp-env do for you). See [Getting Started](https://github.com/JonImmsWordpressDev/strataWP/wiki/Getting-Started) for linking by hand, other setups and a tour of the theme folder.

## Make your first block

Every theme has the `stratawp` CLI as a dev dependency. Run it with `pnpm stratawp` from the theme folder.

**1. Create the block.**

```bash
pnpm stratawp block:new testimonial
```

You should see:

```
✔ Block "testimonial" created!

📁 Files created:
  src/blocks/testimonial/block.json
  src/blocks/testimonial/index.tsx
  src/blocks/testimonial/edit.tsx
  src/blocks/testimonial/render.php
  src/blocks/testimonial/style.css
```

A block that only needs server output can skip JavaScript: `pnpm stratawp block:new testimonial --php-only --attr quote:string --attr author:string` writes just `block.json` (with `supports.autoRegister`), `render.php` and `style.css`, and WordPress 7.0 or later adds it to the editor with a control for each attribute. On older WordPress the editor cannot insert it. The steps below are for the default block.

**2. Give it two fields.** In `src/blocks/testimonial/block.json`, set the title and add the attributes:

```json
"title": "Testimonial",
"attributes": {
  "quote": { "type": "string", "default": "" },
  "author": { "type": "string", "default": "" }
},
```

**3. Edit them in the editor.** Replace `edit.tsx`:

```tsx
import { useBlockProps, RichText } from '@wordpress/block-editor'
import { __ } from '@wordpress/i18n'
import type { BlockEditProps } from '@wordpress/blocks'
import type { TestimonialAttributes } from './block-attributes'

export default function Edit({ attributes, setAttributes }: BlockEditProps<TestimonialAttributes>) {
  return (
    <figure {...useBlockProps()}>
      <RichText
        tagName="blockquote"
        value={attributes.quote}
        onChange={(quote) => setAttributes({ quote })}
        placeholder={__('What did they say?', 'my-theme')}
      />
      <RichText
        tagName="figcaption"
        value={attributes.author}
        onChange={(author) => setAttributes({ author })}
        placeholder={__('Who said it?', 'my-theme')}
      />
    </figure>
  )
}
```

`block-attributes.ts` is written for you from `block.json` when the dev server or a build runs.

**4. Render it on the site.** Replace `render.php`:

```php
<?php
$quote  = $attributes['quote'] ?? '';
$author = $attributes['author'] ?? '';

if ( '' === $quote ) {
	return;
}
?>
<figure <?php echo get_block_wrapper_attributes(); ?>>
	<blockquote><?php echo wp_kses_post( $quote ); ?></blockquote>
	<?php if ( $author ) : ?>
		<figcaption><?php echo wp_kses_post( $author ); ?></figcaption>
	<?php endif; ?>
</figure>
```

**5. Use it.** With `pnpm dev` running, the block rebuilds when you save. In the editor, add the **Testimonial** block, type a quote and a name, and view the page.

The wiki's [Developing](https://github.com/JonImmsWordpressDev/strataWP/wiki/Developing) page covers static blocks, interactive blocks, patterns, template parts, templates and design tokens.

## Learn more

| Wiki page                                                                                             | What it covers                                                |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| [Getting Started](https://github.com/JonImmsWordpressDev/strataWP/wiki/Getting-Started)               | Install, create a theme, link it to WordPress, folder tour    |
| [Developing](https://github.com/JonImmsWordpressDev/strataWP/wiki/Developing)                         | Dev server, blocks, patterns, parts, templates, design tokens |
| [Testing and Quality](https://github.com/JonImmsWordpressDev/strataWP/wiki/Testing-and-Quality)       | Unit tests, theme review, browser tests, `doctor`             |
| [Site Editor and Bake](https://github.com/JonImmsWordpressDev/strataWP/wiki/Site-Editor-and-Bake)     | Bring Site Editor changes back into your theme files (beta)   |
| [Building and Deploying](https://github.com/JonImmsWordpressDev/strataWP/wiki/Building-and-Deploying) | Production zips, `stratawp deploy` (beta), rollback (beta)    |
| [Upgrading from 2.x](https://github.com/JonImmsWordpressDev/strataWP/wiki/Upgrading-from-2.x)         | Move a 2.x theme to 3.0                                       |
| [CLI Reference](https://github.com/JonImmsWordpressDev/strataWP/wiki/CLI-Reference)                   | Every command and flag                                        |
| [Troubleshooting](https://github.com/JonImmsWordpressDev/strataWP/wiki/Troubleshooting)               | Common problems and fixes                                     |

## Stability

Stable: creating a theme (`create-stratawp`), the dev server and production build, blocks and the other generators, design tokens, theme review, `stratawp doctor`, and the PHP core (`stratawp/core`). Changes to them follow semver.

Beta: `stratawp bake` (`bake:plan`, `bake`, `bake:clear`), `stratawp deploy` (with `deploy:*` and `rollback`), `stratawp sync` (`sync:db:pull`, `sync:db:push`, `sync:templates`) and the headless frontend (`@stratawp/headless` and the Next.js app `create-stratawp` scaffolds). They are new, have no users outside the project yet, and may change in a minor release. Their `--help` text says `[beta]`, and each prints one line the first time it runs in a theme (remembered in the theme's `.stratawp/beta-notices.json`). Please [report problems](https://github.com/JonImmsWordpressDev/strataWP/issues) you hit with them.

## Packages

| Package                                                                                | What it does                                                           |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [create-stratawp](https://www.npmjs.com/package/create-stratawp)                       | Creates a theme: `npx create-stratawp my-theme`                        |
| [@stratawp/cli](https://www.npmjs.com/package/@stratawp/cli)                           | The `stratawp` command: generators, build, review, bake, deploy        |
| [@stratawp/vite-plugin](https://www.npmjs.com/package/@stratawp/vite-plugin)           | Vite for WordPress: block builds, PHP reload, design tokens            |
| [stratawp/core](https://packagist.org/packages/stratawp/core) (Composer)               | The PHP framework every theme runs on                                  |
| [@stratawp/testing](https://www.npmjs.com/package/@stratawp/testing)                   | Vitest and Playwright helpers, screenshots, visual compare             |
| [@stratawp/theme-review](https://www.npmjs.com/package/@stratawp/theme-review)         | Checks a theme against the WordPress.org guidelines (approximate)      |
| [@stratawp/stylelint-config](https://www.npmjs.com/package/@stratawp/stylelint-config) | Shared Stylelint rules                                                 |
| [@stratawp/sync](https://www.npmjs.com/package/@stratawp/sync)                         | Database sync and deploy snapshots (beta)                              |
| [@stratawp/headless](https://www.npmjs.com/package/@stratawp/headless)                 | REST client, React hooks and Next.js helpers for headless sites (beta) |
| [@stratawp/explorer](https://www.npmjs.com/package/@stratawp/explorer)                 | Browse a theme's blocks, patterns, templates and parts (optional)      |
| [@stratawp/mcp](https://www.npmjs.com/package/@stratawp/mcp)                           | MCP server that gives AI agents the generators and read-only checks    |

See [Packages](https://github.com/JonImmsWordpressDev/strataWP/wiki/Packages) for current versions and how they fit together. Each package has its own changelog; [CHANGELOG.md](./CHANGELOG.md) links them.

## Working on StrataWP itself

This repository is a pnpm and Turborepo monorepo. The example themes in `examples/` are the source of the templates `create-stratawp` copies.

```bash
git clone https://github.com/JonImmsWordpressDev/strataWP.git
cd strataWP
pnpm install
pnpm build
pnpm test
```

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before you open a pull request. AI coding agents start at [AGENTS.md](./AGENTS.md).

## Getting help

- Something broken? Check [Troubleshooting](https://github.com/JonImmsWordpressDev/strataWP/wiki/Troubleshooting), then run `pnpm stratawp doctor` in your theme folder.
- Found a bug? [Open an issue](https://github.com/JonImmsWordpressDev/strataWP/issues).
- Have a question? [Start a discussion](https://github.com/JonImmsWordpressDev/strataWP/discussions).

## License

GPL-3.0-or-later, like WordPress.

## Acknowledgments

- [Frost](https://frostwp.com/) by WP Engine (GPL): the block design system the example themes build on.
- A prior-art GPL WordPress starter theme: the component architecture.
- [Vite](https://vitejs.dev/): the build tooling.

Built by [Jon Imms](https://jonimms.com/services/custom-wordpress-development/).
