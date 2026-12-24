---
title: Developing
description: Build blocks, patterns, template parts and templates in a StrataWP theme, with design tokens, fonts, images and PHP components explained.
group: Start here
order: 2
---

This page shows the everyday work in a StrataWP theme: styles, scripts, blocks, patterns, template parts, templates, design tokens, fonts, images and PHP components.

Run every command from your theme folder. Keep `pnpm dev` running in its own terminal while you work.

## The dev loop

1. Start the dev server: `pnpm dev`.
2. Edit a file and save.
3. The browser updates by itself.

| You edit                                        | What happens                                          |
| ----------------------------------------------- | ----------------------------------------------------- |
| `src/scss/*`, `src/js/main.ts`                  | Styles and scripts update in place, without a reload. |
| `src/blocks/*`                                  | The changed block rebuilds, then the page reloads.    |
| PHP files, `templates/`, `parts/`, `theme.json` | The page reloads.                                     |
| `tokens/*.json`                                 | `theme.json` is regenerated, then the page reloads.   |

WordPress uses the dev server only when the site is local (`WP_ENVIRONMENT_TYPE` is `local`) and `pnpm dev` is running. Otherwise it uses the files in `dist/` from your last `pnpm build`. See [Getting Started](./getting-started.md#4-tell-wordpress-it-is-a-local-site).

## Styles and scripts

| File                                 | Loaded on                                                 | Notes                                                                                                                |
| ------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `src/js/main.ts`                     | The front end                                             | Loaded as a JavaScript module, so you can `import` npm packages and use `import()`. It imports `src/scss/main.scss`. |
| `src/js/editor.ts`                   | The block editor only                                     | It imports `src/scss/editor.scss`.                                                                                   |
| `src/scss/*.scss`                    | Through the two files above                               | Split into partials such as `_base.scss` and `_typography.scss`.                                                     |
| `assets/css/blocks/core/<block>.css` | Only on pages that use that core block, in the editor too | For example `navigation.css` styles `core/navigation`.                                                               |

To style a core block, create a file named after it in `assets/css/blocks/core/`. This one loads only where a Quote block appears:

```css
/* assets/css/blocks/core/quote.css */
.wp-block-quote {
  border-inline-start-width: 4px;
}
```

## Blocks

A block lives in `src/blocks/<name>/`. StrataWP finds every `block.json` there, builds the block into `dist/blocks/<name>/` and registers it with WordPress. You never register blocks by hand.

By default a new block is **dynamic**: the editor UI is TypeScript (`edit.tsx`), and the page output comes from PHP (`render.php`). Dynamic blocks are easy to change later, because WordPress renders them fresh on every page view.

### Example: a testimonial block

This builds a block with a quote and a name.

**Step 1. Create the block.**

```bash
pnpm stratawp block:new testimonial
```

You should see:

```text
✔ Block "testimonial" created!

📁 Files created:
  src/blocks/testimonial/block.json
  src/blocks/testimonial/index.tsx
  src/blocks/testimonial/edit.tsx
  src/blocks/testimonial/render.php
  src/blocks/testimonial/style.css
```

The block's name is `my-theme/testimonial`. The part before the slash comes from the `Text Domain` in `style.css`.

**Step 2. Describe the block in `block.json`.** The `attributes` are the values the block saves.

```json
{
  "$schema": "https://schemas.wp.org/trunk/block.json",
  "apiVersion": 3,
  "name": "my-theme/testimonial",
  "title": "Testimonial",
  "category": "text",
  "icon": "format-quote",
  "description": "A customer quote with the person's name.",
  "supports": {
    "html": false,
    "align": true
  },
  "attributes": {
    "quote": { "type": "string", "default": "" },
    "author": { "type": "string", "default": "" }
  },
  "editorScript": "file:./index.tsx",
  "render": "file:./render.php",
  "style": "file:./style.css"
}
```

**Step 3. Build the editor UI in `edit.tsx`.**

```tsx
import { useBlockProps, RichText } from '@wordpress/block-editor'
import { __ } from '@wordpress/i18n'
import type { BlockEditProps } from '@wordpress/blocks'
// Generated from block.json by the Vite plugin.
import type { TestimonialAttributes } from './block-attributes'

export default function Edit({ attributes, setAttributes }: BlockEditProps<TestimonialAttributes>) {
  const blockProps = useBlockProps()

  return (
    <figure {...blockProps}>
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

You do not write `block-attributes.ts`. `block:new` creates it, and the dev server and `pnpm build` rewrite it whenever `block.json` changes, so the attribute types match your block. The generated `index.tsx` already uses the same type.

**Step 4. Write the page output in `render.php`.** WordPress passes the saved values in `$attributes`. Escape everything you print.

```php
<?php
/**
 * Testimonial block: front-end output.
 *
 * @package MyTheme
 * @var array $attributes Block attributes from block.json.
 */

$quote  = $attributes['quote'] ?? '';
$author = $attributes['author'] ?? '';

if ( '' === $quote ) {
	return;
}
?>
<figure <?php echo get_block_wrapper_attributes(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>>
	<blockquote><?php echo wp_kses_post( $quote ); ?></blockquote>
	<?php if ( $author ) : ?>
		<figcaption><?php echo wp_kses_post( $author ); ?></figcaption>
	<?php endif; ?>
</figure>
```

**Step 5. Style it in `style.css`.** This file loads in the editor and on the front end.

```css
.wp-block-my-theme-testimonial {
  margin: 0;
  padding: 1.5rem;
  border-inline-start: 4px solid currentcolor;
}

.wp-block-my-theme-testimonial blockquote {
  margin: 0 0 0.75rem;
  font-size: 1.25rem;
}

.wp-block-my-theme-testimonial figcaption {
  font-weight: 600;
}
```

**Step 6. Try it.**

1. With `pnpm dev` running, save the files. You should see `⚒️  Blocks rebuilt, reloading...` in the dev server terminal.
2. In WordPress, edit a page and add the **Testimonial** block.
3. Type a quote and a name, save, and view the page.

**Step 7. Check it.**

```bash
pnpm build
pnpm typecheck
pnpm test
pnpm review
```

Build first if the dev server is not running, so `block-attributes.ts` matches `block.json`. `pnpm test` (basic template) checks that every block has `apiVersion` 3, a valid name, and a `render` or `save`. `pnpm review` should end with `0 errors, 0 warnings, 0 infos`.

### Other kinds of block

| Command                                         | What you get                                                                                                                                                                                                                     |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm stratawp block:new notice --static`       | A **static** block: `save.tsx` writes the HTML into the post, and there is no `render.php`. Use it for content that never needs PHP. Changing its markup later needs a block deprecation.                                        |
| `pnpm stratawp block:new faq --interactive`     | A dynamic block with a `view.ts` store for the WordPress [Interactivity API](https://developer.wordpress.org/block-editor/reference-guides/interactivity-api/) (`viewScriptModule`), and `data-wp-*` directives in `render.php`. |
| `pnpm stratawp block:new slider --view-script`  | A dynamic block with a classic front-end script, `view.ts` (`viewScript`).                                                                                                                                                       |
| `pnpm stratawp block:new badge --php-only`      | A block with no JavaScript: `block.json`, `render.php` and `style.css`. It needs WordPress 7.0 or later. See [PHP-only blocks](#php-only-blocks).                                                                                |
| `pnpm stratawp block:new card --js`             | The default block in plain JavaScript (`index.js`, `edit.jsx`) instead of TypeScript.                                                                                                                                            |
| `pnpm stratawp block:new card --category media` | Sets the block's inserter category.                                                                                                                                                                                              |

`--interactive` cannot be combined with `--static` or `--view-script`. `--php-only` cannot be combined with `--interactive`, `--view-script`, `--static` or `--js`.

`block:new` never overwrites a block. If the folder exists, it writes nothing and exits with code 1. Add `--force` to replace it.

If you delete a block's folder from `src/blocks/`, the next build removes it from `dist/blocks/` too, so it no longer ships.

### PHP-only blocks

A PHP-only block has no editor script. WordPress registers it from `block.json`, shows `render.php` as the preview, and adds controls for its attributes.

```bash
pnpm stratawp block:new badge --php-only --attr label:string --attr count:integer
```

`--attr` adds an attribute as `name:type`. The type is `string`, `number`, `integer` or `boolean`. Repeat the flag for more attributes. It works only with `--php-only`.

This needs WordPress 7.0 or later. Older versions register the block on the server, but the editor cannot insert it.

## Patterns

A pattern is a ready-made group of blocks that editors insert from the block inserter. Each one is a PHP file in `patterns/`.

**Step 1. Create the file.**

```bash
pnpm stratawp pattern:new testimonial-section --category testimonials
```

You should see:

```text
✔ Created patterns/testimonial-section.php

✓ Pattern created successfully!

  Pattern: patterns/testimonial-section.php
  Slug: my-theme/testimonial-section
  Categories: testimonials
  Next: Use in templates with <!-- wp:pattern {"slug":"my-theme/testimonial-section"} /-->
```

The file has a header and starter blocks: a heading, a paragraph and a button, all translatable. The command never overwrites a pattern unless you add `--force`.

**Step 2. Put your blocks in it.** This version uses the testimonial block from above:

```php
<?php
/**
 * Title: Testimonial section
 * Slug: my-theme/testimonial-section
 * Categories: testimonials
 * Description: A heading and a customer quote.
 */
?>
<!-- wp:group {"align":"wide","layout":{"type":"constrained"}} -->
<div class="wp-block-group alignwide">
	<!-- wp:heading {"textAlign":"center"} -->
	<h2 class="wp-block-heading has-text-align-center"><?php echo esc_html__( 'What our customers say', 'my-theme' ); ?></h2>
	<!-- /wp:heading -->

	<!-- wp:my-theme/testimonial {"quote":"StrataWP saved us a week.","author":"Sam Lee"} /-->
</div>
<!-- /wp:group -->
```

**Step 3. Insert it.** In the editor, open the inserter, choose **Patterns**, then **Testimonials**.

Two more flags: `--block-types core/post-content` offers the pattern for those block types, and `--inserter false` hides it from the inserter, for patterns you only use in templates.

Tips for patterns:

- Build with native blocks (`wp:group`, `wp:heading`, `wp:paragraph`, `wp:image`). They stay editable and look right in the editor. Use `wp:html` only for markup no block can produce.
- Never put a plain HTML comment (`<!-- note -->`) between blocks. The editor turns it into a Classic block. Use `<?php /* note */ ?>` instead.
- The `Slug` must start with your theme's text domain, such as `my-theme/`. `pnpm review` checks this, and checks every block name and attribute in the file.
- A pattern is copied into the page when it is inserted. Editing the file later does not change pages that already use it.

By default editors only see your theme's patterns. To bring back the WordPress core patterns, add this to `functions.php`:

```php
add_filter( 'stratawp_theme_patterns_only', '__return_false' );
```

## Template parts

A template part is a reusable piece of a page, such as a header or footer. It lives in `parts/` and is registered in `theme.json`.

```bash
pnpm stratawp part:new announcement --type=header
```

You should see:

```text
✔ Created parts/announcement.html
✔ Updated theme.json
...
  Registered in theme.json templateParts
  Next: Use in templates with <!-- wp:template-part {"slug":"announcement"} /-->
```

`--type` sets the area: `header` and `footer` go in those areas; `sidebar`, `content` and `custom` go in the general area. To show the part, add the line the command printed to a template.

## Templates

A template is a whole-page layout in `templates/`. WordPress picks one by its file name, following the [template hierarchy](https://developer.wordpress.org/themes/basics/template-hierarchy/):

| File                                      | Used for                                             |
| ----------------------------------------- | ---------------------------------------------------- |
| `front-page.html`                         | The front page (see below)                           |
| `index.html`                              | The posts page, and the fallback for everything else |
| `single.html`                             | One post                                             |
| `page.html`                               | One page                                             |
| `page-about.html`                         | Only the page with the slug `about`                  |
| `archive.html`, `search.html`, `404.html` | Archives, search results, not found                  |

A new theme's front page shows sample content. Once you choose a page under **Settings → Reading**, it shows that page's own content instead. The logic is in `patterns/front-page.php`; delete that file and put your own blocks in `front-page.html` if you want a fixed design.

Create a template with:

```bash
pnpm stratawp template:new page-about --type=page
```

You should see `✔ Created templates/page-about.html`. It has the header, the page title and content, and the footer. Edit it to add blocks.

To make a template that editors **choose** from the Template panel instead, give it any other name:

```bash
pnpm stratawp template:new landing
```

The command also adds it to `customTemplates` in `theme.json`, which is what puts it in the panel. `--type page` offers it for pages, `single` for posts and `custom` for both.

## Design tokens and `theme.json`

`theme.json` sets the colours, fonts and spacing editors can pick. In the basic template, six of its lists come from **design tokens** in `tokens/`:

| Token file               | Fills in `theme.json`                              |
| ------------------------ | -------------------------------------------------- |
| `tokens/color.json`      | `settings.color.palette`                           |
| `tokens/gradient.json`   | `settings.color.gradients`                         |
| `tokens/shadow.json`     | `settings.shadow.presets`                          |
| `tokens/typography.json` | `settings.typography.fontSizes` and `fontFamilies` |
| `tokens/spacing.json`    | `settings.spacing.spacingSizes`                    |

The files use the W3C design tokens format, which tools like Tokens Studio can open. Edit those lists in the token files, not in `theme.json`: the next build overwrites them. Everything else in `theme.json` is yours to edit.

**Example: change the primary colour.**

**Step 1.** In `tokens/color.json`, change the `primary` value:

```json
"primary": {
  "$value": "#1d4ed8",
  "$description": "Primary"
},
```

**Step 2.** Regenerate `theme.json`. With `pnpm dev` running this happens when you save. Otherwise run:

```bash
pnpm stratawp tokens
```

You should see:

```text
  updated settings.color.palette
Wrote theme.json, dist/tokens.css from tokens/ (5 files).
```

**Step 3.** Check that `theme.json` matches the tokens (useful in CI):

```bash
pnpm stratawp tokens --check
```

You should see `theme.json matches tokens/ (5 files).` If they differ, it lists what is out of date and exits with code 1.

The token tools also check colour contrast. The colour pairs listed under `contrastPairs` in `tokens/color.json`, and the text and background colours in `theme.json` `styles`, must meet WCAG AA. Below AA you get a warning locally, and a failed build in CI and in `stratawp bundle`. Set `STRATAWP_CONTRAST=warn` to turn that into a warning.

A theme without a `tokens/` folder works too: edit `theme.json` directly. The full token reference is [docs/design-tokens.md](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/design-tokens.md).

## Fonts

`fonts:add` puts a Google Fonts family in your theme, so visitors load it from your site and not from Google.

```bash
pnpm stratawp fonts:add Inter --weights 400,700
```

It does four things:

- downloads the `woff2` files into `assets/fonts/`;
- saves the font's licence next to them, for example `LICENSE-Inter.txt`;
- adds the family to `tokens/typography.json`, or to `theme.json` when the theme has no `tokens/` folder;
- regenerates `theme.json` from the tokens.

The font then appears in the editor's font list. It is not used anywhere until you pick it there or in `theme.json` `styles`.

| Flag         | Default      | Example                                     |
| ------------ | ------------ | ------------------------------------------- |
| `--weights`  | `400,700`    | `--weights 400,500,700`                     |
| `--styles`   | `normal`     | `--styles normal,italic`                    |
| `--subsets`  | `latin`      | `--subsets latin,latin-ext`                 |
| `--fallback` | `sans-serif` | `--fallback serif`                          |
| `--force`    | off          | Replace a font or licence file that differs |

Put quotes around a name with a space: `pnpm stratawp fonts:add "Playfair Display"`. Running the same command again changes nothing.

For the settings screen (**Settings → StrataWP Typography**) and the other loading modes, see [docs/fonts.md](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/fonts.md).

## Images

Put theme images in `src/images/`. `pnpm build` writes them to `dist/images/` with:

- an AVIF and a WebP copy of each JPEG and PNG;
- narrower copies for small screens, at 320, 640, 960, 1280 and 1920 pixels wide. Only sizes below the image's own width are made. They are named like `hero-640w.jpg`, `hero-640w.avif` and `hero-640w.webp`.

StrataWP core's `ImageSizes` component serves these copies. The basic, advanced and store templates have it switched on. In a theme made before 3.2.1, check `functions.php` for it and add it if it is missing:

```php
use StrataWP\Components\ImageSizes;
```

```php
new ImageSizes(),
```

The first line goes with the other `use` lines. The second goes in the list passed to `new Theme(...)`.

To print an image from PHP, give its path relative to `dist/`:

```php
<?php strata_picture( 'images/hero.jpg', array( 'alt' => __( 'Our team', 'my-theme' ) ) ); ?>
```

This prints a `<picture>` with the AVIF and WebP copies and a `srcset`, so the browser picks the smallest file that fits. Image blocks that point at your theme's `dist/images/` folder get the same treatment. Images from the media library are left to WordPress.

To change the widths, formats or quality, set `performance.images` in `vite.config.ts`, then delete `dist/images` so the files are made again. See [docs/quality-gates.md](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/quality-gates.md#avif-and-webp).

## The menu

The header has a Navigation block with no menu of its own, so it shows the menu your site already has. On a new site WordPress makes one from your pages. Edit it under **Appearance → Editor → Navigation**.

## The menu script

WordPress loads a script for the Navigation block on every page that has a responsive menu. StrataWP can wait until a visitor reaches for the menu button. The basic template turns this on. In any other theme that uses StrataWP core, add this to `functions.php`:

```php
add_filter( 'stratawp_lazy_navigation', '__return_true' );
```

It needs WordPress 7.0 or later. It has no effect on a menu with submenus, or on a page where another block needs the same script.

## Tailwind or UnoCSS

You can add either one to an existing theme:

```bash
pnpm stratawp design-system:setup tailwind
```

This installs the packages, writes `tailwind.config.js`, `postcss.config.mjs` and `src/css/design-system.css`, and turns Tailwind on in `vite.config.ts`. Then import the stylesheet at the top of `src/js/main.ts`:

```ts
import '../css/design-system.css'
```

Tailwind finds the class names in your templates, patterns and PHP files by itself.

**UnoCSS** works the same way. Run `pnpm stratawp design-system:setup unocss`, then import its generated styles in `src/js/main.ts` as well:

```ts
import 'virtual:uno.css'
import '../css/design-system.css'
```

UnoCSS does not read your templates and PHP files unless they are listed. The `uno.config.ts` that setup writes lists them. If yours is older than 3.2.1, add this to it:

```ts
content: {
  filesystem: ['templates/**/*.html', 'parts/**/*.html', 'patterns/**/*.php', 'src/**/*.{php,ts,tsx}'],
},
```

## PHP components

Theme PHP code lives in **components**: small classes that each set up one feature. StrataWP's own features (assets, blocks, fonts, accessibility, performance) are components too, listed in `functions.php`.

**Step 1. Create a component.**

```bash
pnpm stratawp component:new Analytics --type=feature
```

You should see:

```text
✔ Created inc/Components/Analytics.php
...
  Namespace: MyTheme\Components
  Next: Register in functions.php: new MyTheme\Components\Analytics(),
```

**Step 2. Add your code.** The class has a `get_slug()` and an `initialize()` method. Hook into WordPress from `initialize()`:

```php
public function initialize(): void {
	add_action( 'wp_head', array( $this, 'print_tag' ) );
}

public function print_tag(): void {
	echo "<!-- analytics tag here -->\n";
}
```

**Step 3. Register it.** In `functions.php`, add it to the list passed to `new Theme(...)`:

```php
$theme = new Theme(
	array(
		new Setup(),
		new Assets(),
		// ...the other components...
		new \MyTheme\Components\Analytics(),
	)
);
```

Classes in `inc/` load automatically. The namespace comes from your theme slug (`my-theme` becomes `MyTheme\`).

## Component explorer

The explorer shows your blocks, patterns, templates and parts in the browser. It is a separate package:

```bash
pnpm add -D @stratawp/explorer
pnpm stratawp explorer
```

It uses port 3000, like the dev server. If `pnpm dev` is running, add `--port 3001`.
