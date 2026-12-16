# @stratawp/theme-review

Theme review checks for StrataWP themes. It approximates the WordPress.org theme guidelines with static checks. It is **not** a certification.

```bash
pnpm add -D @stratawp/theme-review
pnpm exec stratawp-review            # review the current directory
pnpm exec stratawp-review --json     # machine-readable report
pnpm exec stratawp-review --strict   # fail on warnings too
pnpm exec stratawp-review --type=classic   # override the detected theme type (block, classic or hybrid)
```

Exit codes: `0` pass, `1` errors (or warnings with `--strict`), `2` usage or file problem.

## Theme types

The checker detects whether a theme is `block`, `classic` or `hybrid` (block templates plus PHP templates) and applies the rules that fit. Override it in `package.json`:

```json
{
  "stratawp": {
    "themeType": "hybrid",
    "review": {
      "ignore": ["legacy/**"],
      "rules": { "THEME-005": "off", "THEME-009": "info" }
    }
  }
}
```

Rule overrides accept `off`, `info`, `warn` or `error`. Always ignored: `vendor/`, `node_modules/`, `dist/`, and `*-generated.*` files.

## Rules

| Id        | Applies to      | Check                                                                                                                                                 | Default         |
| --------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| THEME-001 | all             | `style.css` has Theme Name, Version, License, License URI, Text Domain                                                                                | error           |
| THEME-002 | all             | `style.css` has Tested up to, Requires at least, Requires PHP, Description, Author                                                                    | warning         |
| THEME-003 | all             | a `screenshot.{png,jpg,jpeg,gif,webp,avif}` exists; a PNG is checked for 1200×900                                                                     | error / warning |
| THEME-004 | classic, hybrid | `index.php` exists                                                                                                                                    | error           |
| THEME-005 | all             | `readme.txt` exists                                                                                                                                   | warning         |
| THEME-006 | block, hybrid   | `templates/index.html` and a valid `theme.json` with `version` (a missing `$schema` is a warning); in hybrid themes only once either file exists      | error           |
| THEME-007 | block, hybrid   | pattern headers have Title and a Slug namespaced to the text domain                                                                                   | warning         |
| THEME-008 | all             | gettext calls use the declared text domain                                                                                                            | warning         |
| THEME-009 | all             | top-level functions, classes and constants are prefixed or namespaced                                                                                 | warning         |
| THEME-010 | all             | no `register_post_type`, `register_taxonomy` or `add_shortcode`                                                                                       | warning         |
| THEME-011 | all             | no remote scripts or styles                                                                                                                           | warning         |
| THEME-012 | all             | no `eval()` / `create_function()` (error); `base64_decode()` (warning)                                                                                | error / warning |
| THEME-013 | classic, hybrid | `wp_head()` and `wp_footer()` are called                                                                                                              | error           |
| THEME-014 | block, hybrid   | markup only references presets that `theme.json` defines (`var:preset\|type\|slug`)                                                                   | warning         |
| THEME-015 | block, hybrid   | block comments in `templates/`, `parts/` and `patterns/` name a core or theme block and use valid attributes (see below); third-party blocks are info | error / warning |

Output escaping is left to PHPCS, which checks it properly.

## Block markup (THEME-015)

THEME-015 reads the block comment delimiters (`<!-- wp:name {attributes} -->`) in `templates/*.html`, `parts/*.html` and `patterns/*.php` and checks each one against the block definitions, so mistakes show up in the review instead of as "This block contains unexpected content" in the editor. Each finding gives the file, line, block and problem.

| Problem                                                                                     | Severity |
| ------------------------------------------------------------------------------------------- | -------- |
| an unknown `core/` block, or an unknown block in the theme's namespace (with a suggestion)  | error    |
| attributes that are not valid JSON                                                          | error    |
| an attribute value of the wrong type, or outside its `enum`                                 | error    |
| a comment that looks like a delimiter but that WordPress keeps as HTML (`<!-- wp:Para -->`) | error    |
| an attribute the block does not define (with a suggestion)                                  | warning  |
| an attribute WordPress reads from the HTML (`source`), so the comment value is ignored      | info     |
| a block from another namespace (a plugin's block), which is not checked                     | info     |

Core blocks come from a snapshot, `src/data/core-blocks.json`, generated from the `@wordpress/block-library` version pinned in this package's `devDependencies`, so the review keeps zero runtime dependencies. The report prints the snapshot's version (`Core blocks: @wordpress/block-library 10.2.1 (snapshot)`, and `coreBlocks` in `--json`), so a stale one is easy to spot. The theme's own blocks come from every `block.json` in the theme (for example `src/blocks/*/block.json`), and names passed to `register_block_type()` in PHP are accepted without attribute checks.

Attributes that are valid in saved markup without being listed in `block.json` are accepted: `lock`, `metadata`, `style` and `className` on every block, and those a block's `supports` add (`align`, `anchor`, `ariaLabel`, `allowedBlocks`, `layout`, `backgroundColor`, `textColor`, `gradient`, `borderColor`, `fontSize`, `fontFamily`, `fitText`, `settings`). So are attributes and types that only an older version of a block declared, such as a heading's `textAlign` or a number `width` on an image: WordPress migrates them through the block's deprecations, and themes that support older WordPress versions need them. In patterns, PHP inside the attribute JSON (`{"url":"<?php echo esc_url( $src ); ?>"}`) is skipped, and delimiters that PHP builds are not checked.

To refresh the snapshot, pin the `@wordpress/block-library` version for the WordPress release the themes are tested up to (its `wp-X.Y` npm dist-tag) and run:

```bash
pnpm --filter @stratawp/theme-review add -D --save-exact @wordpress/block-library@<version>
pnpm --filter @stratawp/theme-review blocks:snapshot
```

A test fails while the committed snapshot does not match the installed package. Renovate leaves this dev dependency alone (`renovate.json`), so it moves with WordPress releases rather than npm releases.
