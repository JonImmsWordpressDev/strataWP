# StrataWP Quick Reference Cheat Sheet

## Installation & Setup

```bash
# Create a new theme (run from anywhere OUTSIDE WordPress directory!)
cd ~/Projects
npx create-stratawp my-theme
```

**The CLI does everything:**

1. ✅ Interactive setup wizard
2. 🎨 **Template selection** - Choose from example themes:
   - **Basic Theme** - Essential blocks and clean structure
   - **Advanced Theme** - Advanced layouts; pairs with the `strata-advanced-content` companion plugin (portfolio, team, testimonial, case-study content)
   - **Store Theme** - WooCommerce ready
   - **Minimal** - Start from scratch
3. ✅ Choice of CSS frameworks for the Minimal template (vanilla, Tailwind, UnoCSS)
4. ✨ **Automatically detects and links to WordPress!**
5. 🔌 **Advanced only:** offers to copy the companion plugin into the linked site (then activate it under Plugins)

**What happens automatically:**

- 📦 Copies selected theme from bundled templates
- ✏️ Customizes with your name and details
- 🔍 Scans Local by Flywheel & MAMP sites
- 🔗 Creates symlink automatically!

**Then start developing:**

```bash
cd my-theme
pnpm dev  # Keep terminal open!
```

**Build for production:**

```bash
pnpm build
```

**Manual linking (if needed):**

```bash
# Only if you skipped auto-linking
ln -s "$(pwd)" ~/Local\ Sites/mysite/app/public/wp-content/themes/my-theme
```

## CLI Commands

### Project

```bash
pnpm dev              # Start dev server (http://localhost:3000)
pnpm build            # Production build
pnpm lint:css         # Stylelint (nesting depth, specificity, custom properties)
pnpm review           # Theme review (WordPress.org guidelines, approximate)
pnpm ai:check         # Build, then review (the gate AI agents run)
```

### Generate Components

```bash
# Blocks
stratawp block:new <name> [options]   # Always dynamic: render.php renders it, save returns null
  --category <category>      # Block category (default: common)
  --styleFramework <fw>      # none|tailwind|unocss
  --interactive              # Add a view.ts Interactivity API store (viewScriptModule)
  --php-only                 # No JavaScript: block.json (supports.autoRegister) + render.php, WordPress 7.0+
  --attr <name:type>         # With --php-only: string|number|integer|boolean attribute, repeatable

# PHP Components
stratawp component:new <name> [options]
  --type <type>              # service|feature|integration|custom
  --namespace <namespace>    # PHP namespace

# Templates
stratawp template:new <name> [options]  # templates/<name>.html, offered to editors through theme.json
  --type <type>              # page|single|archive|404|home|search|custom
  --description <text>       # Template description

# Template Parts
stratawp part:new <name> [options]   # parts/<name>.html, registered in theme.json
  --type <type>              # header|footer|sidebar|content|custom

# Block Patterns
stratawp pattern:new <name> [options]  # patterns/<name>.php, slug <text domain>/<name>
  --category <slugs>         # Categories header, comma-separated (default: featured)
  --block-types <names>      # Block Types header, e.g. core/post-content
  --inserter false           # Inserter: no (hidden from the inserter)
  --force                    # Replace an existing pattern

# Self-hosted Google Fonts (woff2 + licence in assets/fonts, fontFace in theme.json or tokens/)
stratawp fonts:add <family> [options]   # Quote names with spaces: "Playfair Display"
  --weights <list>           # Comma-separated weights (default: 400,700)
  --styles <list>            # normal|italic, comma-separated (default: normal)
  --subsets <list>           # Google subsets, comma-separated (default: latin)
  --fallback <generic>       # Generic family after the font (default: sans-serif)
  --force                    # Replace font or licence files that differ

# Design System
stratawp design-system:setup <framework>
  # tailwind|unocss
```

### Theme Review

```bash
# In a generated theme (devDependency @stratawp/theme-review, script "review")
pnpm review
pnpm exec stratawp-review --json         # Machine-readable report
pnpm exec stratawp-review --strict       # Fail on warnings too

# Via the CLI, for any theme directory
stratawp theme:review [dir]
  --json                     # Print the report as JSON
  --strict                   # Fail on warnings as well as errors
  --type <type>              # Override detected type: block|classic|hybrid

# In the StrataWP repository: all three examples and three templates
pnpm review                  # Expected: 0 errors, 0 warnings per theme
```

Exit codes: `0` pass, `1` errors (or warnings with `--strict`), `2` usage problem. Rules and config: [AI tooling](./docs/ai-tooling.md).

### Critical CSS

```bash
stratawp critical [options]              # After pnpm build, against a running site
  --url <url>                # Page to extract from; repeat for more (default WP_BASE_URL, then http://localhost:8888/)
  --dist <dir>               # Theme build directory (default dist)
  --out <file>               # Output (default dist/critical/critical.css, inlined by the CriticalCss component)
```

### Doctor

```bash
stratawp doctor                # Run from a theme directory
  --json                     # Print the results as JSON
```

Checks Node and pnpm against the theme's `package.json` `engines` (StrataWP's minimums, Node `>=22.12` and pnpm `>=12`, the root `engines`, when it has none), the `Requires PHP` and `Requires at least` headers in `style.css`, `vendor/stratawp/core/autoload.php`, `theme.json` against the bundled schema, a production build (`dist/.vite/manifest.json`), WP-CLI (`wp --info`), the deploy config (readable, no plaintext `password` or `passphrase`) and `~/.stratawp/deploy-config.json` mode `600`. Each check reports pass, warn or fail; the exit code is `1` when any check fails.

### Screenshots

```bash
stratawp screenshots [options]           # Needs a running site and Chromium
  --routes <list>            # Comma-separated paths, e.g. /,/blog (default: / and a 404 path)
  --widths <list>            # Comma-separated widths, e.g. 1280,390 (default)
  --out <dir>                # Output directory (default .stratawp/screenshots)
  --base-url <url>           # Site URL (default WP_BASE_URL, then http://localhost:8888)

# The same capture, straight from @stratawp/testing
pnpm exec playwright install chromium    # Once
pnpm exec stratawp-screenshots capture --routes=/,/blog --base-url=http://my-site.local
```

A theme's own `screenshot.png` must be 1200x900 (the review checks it).

### Testing

```bash
pnpm test:e2e                # Cross-browser smoke tests (WP_BASE_URL=<site>)
pnpm test:visual             # Opt-in screenshot compare against recorded baselines
```

Visual baselines are recorded on a CI runner, not locally. In GitHub Actions run **Visual (record or compare baselines)** with mode `record`, download the `visual-baselines` artifact and commit it under `e2e/visual/__screenshots__/`. From then on run it with mode `compare` to fail on any diff. Details: [AI tooling](./docs/ai-tooling.md#screenshots-and-visual-checks).

In the StrataWP repository itself, `pnpm test:smoke` (cross-browser smoke) and `pnpm test:e2e` (axe accessibility) run against `examples/basic-theme` and need a running wp-env; `pnpm lint:css` and `pnpm review` need nothing running.

### Explorer

Optional add-on: `pnpm add -D @stratawp/explorer` first.

```bash
stratawp explorer [options]
  -p, --port <port>          # Port (default: 3000)
  -H, --host <host>          # Host (default: localhost)
  --no-open                  # Don't open browser
```

### Deployment

```bash
stratawp deploy:setup                    # Interactive configuration
stratawp deploy production               # Deploy to environment
stratawp deploy production --dry-run     # Preview changes
stratawp deploy production --force       # Skip confirmation
stratawp deploy production --fresh       # Upload all files (ignore manifest)
stratawp deploy production --no-backup   # Skip pre-deploy snapshot
stratawp deploy production --verbose     # Show debug output
stratawp deploy production --clear-baked # Clear queued Site Editor copies after the upload
stratawp deploy:test production          # Test connection
stratawp deploy:list                     # List environments
```

**Post-deploy actions (automatic with SSH deployments):**

- WordPress cache flush (`wp cache flush` + `wp transient delete --all`)
- PHP OPcache invalidation
- Old backup cleanup (keeps last N, configurable)
- Custom WP-CLI commands (via `postDeploy.wpCliCommands` config)
- Validation checks (file existence, WP health, HTTP response)

### FSE Template Sync

Sync WordPress Full Site Editing templates between local and production databases:

```bash
stratawp sync:templates production --all              # Sync all templates
stratawp sync:templates production --template=home    # Sync specific template
stratawp sync:templates production --all --dry-run    # Preview without changes
stratawp sync:templates:list production               # List local vs remote templates
stratawp sync:templates production --wp-cli=/path/wp  # Custom WP-CLI path
stratawp sync:templates production --wp-path=/wp/root # Custom WordPress root
```

### Bake (Site Editor edits → theme files)

Run from the theme directory. A Site Editor copy in the database overrides the theme file until it is cleared.

```bash
stratawp bake:plan production                 # Read-only: what differs between site and theme
stratawp bake:plan production --json          # Same, as JSON
stratawp bake production --dry-run            # Show what bake would write and queue
stratawp bake production                      # Write edits into templates/, parts/, theme.json
stratawp bake production --only templates,parts   # Limit kinds (templates, parts, styles)
stratawp bake production --yes-to-safe --accept-suggested   # No prompts for safe items and suggestions
stratawp bake:clear production --dry-run      # List the queued database copies
stratawp bake:clear production                # Trash them (asks; --yes without a terminal)
```

- `bake` never writes to the site; it writes theme files and `.stratawp-bake.json`. Commit both.
- Conflicts always need an answer. Without a terminal they are left unresolved (exit 1).
- Restore a cleared template or part: `wp eval 'wp_untrash_post( <id> ); wp_publish_post( <id> );'`
- Undo a Global Styles reset from the Site Editor's Styles revisions.

### Database Sync

```bash
stratawp sync:db:pull production         # Pull remote DB to local
stratawp sync:db:push staging            # Push local DB to remote
stratawp sync:db:pull production --tables=wp_posts,wp_postmeta  # Specific tables
stratawp sync:db:pull production --no-url-replace  # Skip URL replacement
stratawp sync:db:pull production --dry-run  # Preview without changes
```

### Rollback & Snapshots

`stratawp deploy` saves a local snapshot of the theme files it ships in `.stratawp-snapshots/` (theme files only, no database). On SSH environments the server also keeps a copy of the previous theme folder, and `stratawp rollback` restores it.

```bash
stratawp rollback production             # Pick a server backup and restore it (SSH only)
stratawp rollback production 1           # Restore the newest backup
stratawp rollback production 1 --force   # Without the confirmation (protected environments still ask)
stratawp rollback:list                   # List all snapshots
stratawp rollback:list --environment=production  # Filter by environment
stratawp rollback:list --limit=20        # Show more snapshots
stratawp rollback:diff 1 2               # Compare snapshots by index
stratawp rollback:mark-stable 1          # Mark snapshot as stable
```

### Package Updates

```bash
stratawp update                          # Check and apply updates interactively
stratawp update --check                  # Check for updates without applying
stratawp update --force                  # Apply all updates without prompts
```

## File Structure

```
my-theme/
├── inc/                    # PHP
│   ├── Components/         # Theme components
│   │   └── *.php
│   └── functions.php       # Component loader
├── patterns/               # Block patterns
│   └── *.php
├── parts/                  # Template parts
│   └── *.html
├── src/                    # Source files
│   ├── blocks/            # Gutenberg blocks
│   │   └── block-name/
│   │       ├── block.json
│   │       ├── index.tsx      # registerBlockType, save: () => null
│   │       ├── edit.tsx       # Editor UI
│   │       ├── render.php     # Front-end output
│   │       ├── style.css
│   │       └── view.ts        # With --interactive: Interactivity API store
│   ├── scss/              # Styles
│   │   ├── _variables.scss
│   │   ├── _custom.scss
│   │   └── main.scss
│   └── main.ts            # Entry point
├── templates/              # FSE templates
│   └── *.html
├── dist/                   # Build output
├── functions.php           # Theme entry
├── style.css               # Theme metadata
├── theme.json              # FSE config
├── package.json
├── tsconfig.json
├── vite.config.ts
├── .stratawp-deploy.json   # Deployment config (optional)
├── .stratawp-sync.json     # Sync config (optional)
└── .stratawp-snapshots/    # Deployment snapshots (auto-generated)
```

## Block Development

### Block Registration (block.json)

```json
{
  "apiVersion": 3,
  "name": "my-theme/my-block",
  "title": "My Block",
  "category": "design",
  "icon": "star-filled",
  "description": "Block description",
  "keywords": ["keyword1", "keyword2"],
  "attributes": {
    "content": {
      "type": "string",
      "default": ""
    }
  },
  "supports": {
    "html": false,
    "color": {
      "background": true,
      "text": true
    },
    "spacing": {
      "padding": true,
      "margin": true
    }
  },
  "editorScript": "file:./index.tsx",
  "render": "file:./render.php",
  "style": "file:./style.css"
}
```

### Edit Component (edit.tsx)

```tsx
import { useBlockProps, RichText } from '@wordpress/block-editor'

export default function Edit({ attributes, setAttributes }) {
  const blockProps = useBlockProps()

  return (
    <div {...blockProps}>
      <RichText
        tagName="p"
        value={attributes.content}
        onChange={(content) => setAttributes({ content })}
        placeholder="Enter text..."
      />
    </div>
  )
}
```

### Registration (index.tsx)

```tsx
import { registerBlockType, type BlockConfiguration } from '@wordpress/blocks'
import metadata from './block.json'
import Edit from './edit'

registerBlockType(metadata as BlockConfiguration, {
  edit: Edit,
  save: () => null, // Dynamic block, rendered by render.php
})
```

### Front-End Output (render.php)

```php
<?php
$block_wrapper_attributes = get_block_wrapper_attributes();
?>
<div <?php echo $block_wrapper_attributes; ?>>
  <p><?php echo esc_html( $attributes['content'] ?? '' ); ?></p>
</div>
```

## PHP Components

### Analytics Component (Internal Traffic Exclusion)

The Analytics component sets a `dev=true` cookie for internal users, enabling GA4 traffic exclusion:

```php
// In your theme's functions.php
use StrataWP\Components\Analytics;

$theme = new Theme([
    // ... other components
    new Analytics(),
]);
```

**Settings:** Configure at Settings → StrataWP Analytics

**Exclusion Modes:**

- `Admins only` - Users with `manage_options` capability
- `All logged-in users` - Any authenticated user
- `Disabled` - No cookie set (default)

**GA4 Setup:**

1. Enable mode in WordPress admin
2. GA4 → Admin → Data Streams → Configure tag settings
3. Define internal traffic rule matching "dev" cookie
4. Activate filter in Data Settings → Data Filters

### Custom Component Template

```php
<?php
namespace MyTheme\Components;

use StrataWP\Core\ComponentInterface;

class MyComponent implements ComponentInterface {
    public function init(): void {
        add_action('wp_enqueue_scripts', [$this, 'enqueue_assets']);
        add_filter('the_content', [$this, 'modify_content']);
    }

    public function enqueue_assets(): void {
        wp_enqueue_style('my-style', get_template_directory_uri() . '/assets/style.css');
    }

    public function modify_content(string $content): string {
        return $content . '<p>Added by component</p>';
    }
}
```

## Block Patterns

```php
<?php
/**
 * Title: Pattern Title
 * Slug: my-theme/pattern-slug
 * Categories: featured
 * Description: Pattern description
 */
?>

<!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group">
    <!-- wp:heading {"level":2} -->
    <h2>Heading</h2>
    <!-- /wp:heading -->

    <!-- wp:paragraph -->
    <p>Content here.</p>
    <!-- /wp:paragraph -->
</div>
<!-- /wp:group -->
```

## Templates

### Basic Template Structure

```html
<!-- wp:template-part {"slug":"header","tagName":"header"} /-->

<!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group">
  <!-- Content -->
</div>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","tagName":"footer"} /-->
```

### Query Loop (Blog)

```html
<!-- wp:query {"queryId":0,"query":{"perPage":10,"pages":0,"offset":0}} -->
<div class="wp-block-query">
  <!-- wp:post-template -->
  <!-- wp:post-title {"isLink":true} /-->
  <!-- wp:post-excerpt /-->
  <!-- wp:post-date /-->
  <!-- /wp:post-template -->

  <!-- wp:query-pagination -->
  <!-- wp:query-pagination-previous /-->
  <!-- wp:query-pagination-numbers /-->
  <!-- wp:query-pagination-next /-->
  <!-- /wp:query-pagination -->
</div>
<!-- /wp:query -->
```

## Headless WordPress

### Client Setup

```typescript
import { WordPressClient } from '@stratawp/headless'

const client = new WordPressClient({
  baseUrl: 'https://your-site.com',
  auth: {
    type: 'application-password',
    username: 'admin',
    password: 'xxxx xxxx xxxx xxxx',
  },
})
```

### React Hooks

```tsx
import { usePosts, usePost } from '@stratawp/headless/react'

// Fetch posts
const { data, isLoading } = usePosts({
  client,
  params: { per_page: 10, _embed: true },
})

// Fetch single post
const { data: post } = usePost({
  client,
  slug: 'my-post',
})
```

### Next.js

```tsx
// app/blog/page.tsx
import { getAllPosts } from '@stratawp/headless/next'

export const revalidate = 60

export default async function BlogPage() {
  const posts = await getAllPosts(client)
  return <div>{/* ... */}</div>
}

// app/blog/[slug]/page.tsx
export async function generateStaticParams() {
  return await generatePostParams(client)
}
```

## theme.json Quick Reference

### Colors

```json
{
  "settings": {
    "color": {
      "palette": [
        {
          "slug": "primary",
          "color": "#0000ff",
          "name": "Primary"
        }
      ]
    }
  }
}
```

### Typography

```json
{
  "settings": {
    "typography": {
      "fontFamilies": [
        {
          "fontFamily": "system-ui, sans-serif",
          "slug": "body",
          "name": "Body"
        }
      ],
      "fontSizes": [
        {
          "slug": "small",
          "size": "0.875rem",
          "name": "Small"
        }
      ]
    }
  }
}
```

### Spacing

```json
{
  "settings": {
    "spacing": {
      "spacingScale": {
        "steps": 0
      },
      "spacingSizes": [
        {
          "slug": "small",
          "size": "1rem",
          "name": "Small"
        }
      ]
    }
  }
}
```

## Common Block Patterns

### Two Column Layout

```html
<!-- wp:columns -->
<div class="wp-block-columns">
  <!-- wp:column -->
  <div class="wp-block-column">
    <!-- Left content -->
  </div>
  <!-- /wp:column -->

  <!-- wp:column -->
  <div class="wp-block-column">
    <!-- Right content -->
  </div>
  <!-- /wp:column -->
</div>
<!-- /wp:columns -->
```

### Cover Block with Overlay

```html
<!-- wp:cover {"url":"image.jpg","dimRatio":50} -->
<div class="wp-block-cover">
  <span aria-hidden="true" class="wp-block-cover__background has-background-dim"></span>
  <div class="wp-block-cover__inner-container">
    <!-- Content -->
  </div>
</div>
<!-- /wp:cover -->
```

### Button

```html
<!-- wp:buttons -->
<div class="wp-block-buttons">
  <!-- wp:button -->
  <div class="wp-block-button">
    <a class="wp-block-button__link wp-element-button">Click Me</a>
  </div>
  <!-- /wp:button -->
</div>
<!-- /wp:buttons -->
```

## Troubleshooting

### Clear Cache & Rebuild

```bash
rm -rf node_modules dist .vite
pnpm install
pnpm build
```

### Check Versions

```bash
node --version          # Should be 18+
pnpm --version
php --version          # Should be 8.1+
wp --version           # WordPress CLI
stratawp --version     # StrataWP CLI
```

### Update StrataWP Packages

Check for and apply updates to all @stratawp/\* packages:

```bash
stratawp update                 # Interactive update
stratawp update --check         # Check only, don't apply
stratawp update --force         # Apply all updates without prompts
```

### Update StrataWP CLI (Development)

If new commands aren't showing up after pulling changes from the repo:

```bash
# From the StrataWP repository root
cd packages/cli
pnpm build
npm install -g .

# Verify the update
stratawp --help
```

### Common Fixes

```bash
# Port already in use
pnpm dev --port 3001

# TypeScript errors
pnpm exec tsc --noEmit

# Stylelint errors
pnpm lint:css --fix

# Permission errors (symlink)
sudo ln -s "$(pwd)" /path/to/wordpress/wp-content/themes/my-theme

# Deploy commands not found
# Update the CLI (see "Update StrataWP CLI" above)
```

## Useful Snippets

### Add Custom Post Type

Put this in a plugin, not in the theme: the WordPress.org guidelines reserve content types for plugins, and the review (`THEME-010`) warns on `register_post_type` and `register_taxonomy` in a theme. The Advanced template's types live in `plugins/strata-advanced-content`, which is a working example.

```php
register_post_type('portfolio', [
    'labels' => [
        'name' => 'Portfolio',
        'singular_name' => 'Portfolio Item',
    ],
    'public' => true,
    'has_archive' => true,
    'show_in_rest' => true,
    'supports' => ['title', 'editor', 'thumbnail'],
]);
```

### Add Custom Taxonomy

```php
register_taxonomy('portfolio_category', 'portfolio', [
    'labels' => [
        'name' => 'Categories',
        'singular_name' => 'Category',
    ],
    'hierarchical' => true,
    'show_in_rest' => true,
]);
```

### Enqueue Block Script

```php
wp_enqueue_block_editor_script(
    'my-block-script',
    get_template_directory_uri() . '/dist/my-block.js',
    ['wp-blocks', 'wp-element', 'wp-block-editor']
);
```

## Resources

- **Docs**: https://github.com/JonImmsWordpressDev/StrataWP#readme
- **Getting Started**: [GETTING_STARTED.md](./GETTING_STARTED.md)
- **Issues**: https://github.com/JonImmsWordpressDev/StrataWP/issues
- **WordPress**: https://developer.wordpress.org/
- **Vite**: https://vitejs.dev/
- **React**: https://react.dev/

---

**Pro Tip:** Bookmark this page for quick reference during development! 🚀
