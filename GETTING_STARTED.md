# Getting Started with StrataWP

Welcome to StrataWP! This guide will walk you through everything you need to know to build modern WordPress themes with StrataWP, from installation to deployment.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Installation](#installation)
3. [Your First Theme](#your-first-theme)
4. [Development Workflow](#development-workflow)
5. [Creating Components](#creating-components)
6. [Checking Your Theme](#checking-your-theme)
7. [Building for Production](#building-for-production)
8. [Advanced Features](#advanced-features)
9. [Troubleshooting](#troubleshooting)
10. [Next Steps](#next-steps)

## Prerequisites

Before you start, make sure you have:

### Required

- **Node.js** 22.12 or higher
- **pnpm** (recommended) or npm
- **PHP** 8.1 or higher
- **WordPress** 6.7 or higher (what StrataWP is developed against)
- **Local WordPress development environment** (Local by Flywheel, MAMP, Docker, etc.)

Note: the generated themes' `style.css` headers declare `Requires at least: 6.7` and `Tested up to: 7.1`. Adjust `Tested up to` to the WordPress version you have actually tested against.

### Recommended

- **VS Code** with these extensions:
  - ESLint
  - Prettier
  - PHP Intelephense
  - TypeScript and JavaScript Language Features
- **Basic knowledge** of:
  - JavaScript/TypeScript
  - React
  - WordPress Block Themes (FSE)
  - Command line basics

### Install pnpm (if you don't have it)

```bash
npm install -g pnpm
```

## Understanding the Setup

**Important for Beginners:**

Before we start, let's understand WHERE you'll be working:

1. **Do NOT work directly in your WordPress `wp-content/themes/` directory**
   - Instead, create your theme files in a separate location (e.g., `~/Projects/` or `~/Documents/`)

2. **Your WordPress installation** is typically at:
   - Local by Flywheel: `/Users/yourname/Local Sites/sitename/app/public`
   - MAMP: `/Applications/MAMP/htdocs/sitename`
   - Docker: `/var/www/html` (inside container)

3. **Your StrataWP development directory** should be separate:
   - Example: `/Users/yourname/Projects/StrataWP`
   - Example: `/Users/yourname/Documents/my-themes`

4. **We'll use symlinks** to connect your development directory to WordPress
   - This keeps your code organized and makes updates easier

**All terminal commands in this guide should be run in your development directory, NOT in WordPress!**

## Installation

### Option 1: Create a New Theme with CLI (Recommended)

The fastest and easiest way to get started:

**Step-by-step instructions:**

1. **Open your terminal** (Terminal on Mac, Command Prompt or PowerShell on Windows)

2. **Navigate to your projects folder** (NOT your WordPress directory):

   ```bash
   # Create a projects folder if you don't have one
   mkdir -p ~/Projects
   cd ~/Projects
   ```

3. **Run create-stratawp**:

   ```bash
   npx create-stratawp my-awesome-theme
   ```

   The CLI will guide you through:
   - **Theme name and details** - Name, description, author
   - **🎨 Template selection** - Choose your starting point:
     - **Basic Theme** - Recommended for beginners, includes essential blocks
     - **Advanced Theme** - Advanced layouts and custom blocks; works with a companion plugin for portfolio, team, testimonial and case-study content
     - **Store Theme** - WooCommerce ready with product blocks
     - **Minimal** - Start from scratch
   - **CSS framework** (Minimal template only) - Choose vanilla, Tailwind or UnoCSS
   - ✨ **WordPress linking** - Automatically detects your installations!
   - **Companion plugin** (Advanced template only) - After linking, you are asked whether to copy the `strata-advanced-content` plugin into the site

4. **Select your WordPress site** (NEW!):

   The CLI will automatically detect your WordPress installations:
   - 🔍 Scans Local by Flywheel sites (`~/Local Sites/`)
   - 🔍 Scans MAMP installations (`/Applications/MAMP/htdocs/`)
   - 🔍 Shows all detected WordPress sites

   Just select your site from the list and the theme is automatically linked!

   **Advanced template:** right after linking, you are asked whether to install the companion plugin (`strata-advanced-content`) into that site. Say yes, then activate it under `Plugins`. See [The Advanced template's companion plugin](#the-advanced-templates-companion-plugin).

   **If no sites are detected**, you can manually create the symlink:

   ```bash
   ln -s "$(pwd)" /path/to/wordpress/wp-content/themes/my-awesome-theme
   ```

5. **Navigate to your theme**:

   ```bash
   cd my-awesome-theme
   ```

   You're now in: `~/Projects/my-awesome-theme/`

6. **Activate in WordPress**:
   - Open your WordPress site in a browser
   - Go to `WordPress Admin → Appearance → Themes`
   - Find your theme and click "Activate"

7. **Start the development server**:

   ```bash
   pnpm dev
   ```

   Keep this terminal window open! The dev server needs to run continuously.

**Then in WordPress:**

- Your browser will have hot-reload at your WordPress URL!
- Make changes to your files and see them instantly

### Option 2: Use Example Themes

If you want to explore the example themes that come with StrataWP:

**Step-by-step instructions:**

1. **Open your terminal** (Terminal on Mac, Command Prompt or PowerShell on Windows)

2. **Navigate to your projects folder** (NOT your WordPress directory):

   ```bash
   # Create a projects folder if you don't have one
   mkdir -p ~/Projects
   cd ~/Projects
   ```

3. **Clone the StrataWP repository**:

   ```bash
   git clone https://github.com/JonImmsWordpressDev/StrataWP.git
   cd StrataWP
   ```

   You're now in: `~/Projects/StrataWP/`

4. **Install all dependencies**:

   ```bash
   pnpm install
   ```

5. **Link the example theme to WordPress**:

   ```bash
   # Replace /path/to/wordpress with YOUR WordPress path
   # Example for Local by Flywheel:
   ln -s "$(pwd)/examples/basic-theme" ~/Local\ Sites/mysite/app/public/wp-content/themes/stratawp-basic

   # Example for MAMP:
   # ln -s "$(pwd)/examples/basic-theme" /Applications/MAMP/htdocs/mysite/wp-content/themes/stratawp-basic
   ```

6. **Navigate to the example theme**:

   ```bash
   cd examples/basic-theme
   ```

   You're now in: `~/Projects/StrataWP/examples/basic-theme/`

7. **Start the development server**:

   ```bash
   pnpm dev
   ```

   Keep this terminal window open! The dev server needs to run continuously.

**Then in WordPress:**

1. Go to `WordPress Admin → Appearance → Themes`
2. Activate "StrataWP Basic"
3. Your browser will have hot-reload at your WordPress URL!

**Why symlink?** This keeps your development files separate from WordPress and makes it easier to manage and update.

### Option 3: Copy and Customize an Example Theme

To create your own theme based on an example (advanced users):

**Step-by-step instructions:**

1. **Open your terminal and navigate to your projects folder**:

   ```bash
   cd ~/Projects
   ```

2. **Copy the basic theme as your starting point**:

   ```bash
   # Make sure you've cloned StrataWP first (see Option 1)
   cp -r StrataWP/examples/basic-theme my-awesome-theme
   cd my-awesome-theme
   ```

   You're now in: `~/Projects/my-awesome-theme/`

3. **Update the theme name in `style.css`**:
   - Open `style.css` in your editor
   - Change `Theme Name: StrataWP Basic` to `Theme Name: My Awesome Theme`
   - Save the file

4. **Install dependencies**:

   ```bash
   pnpm install
   ```

5. **Link your theme to WordPress**:

   ```bash
   # Replace with YOUR WordPress path
   # Example for Local by Flywheel:
   ln -s "$(pwd)" ~/Local\ Sites/mysite/app/public/wp-content/themes/my-awesome-theme

   # Example for MAMP:
   # ln -s "$(pwd)" /Applications/MAMP/htdocs/mysite/wp-content/themes/my-awesome-theme
   ```

6. **Start development**:

   ```bash
   pnpm dev
   ```

   Keep this terminal window open while developing!

### Option 4: Clone and Explore All Examples (For Contributors)

If you want to contribute to StrataWP or explore all examples:

```bash
# Clone the repository (OUTSIDE your WordPress themes directory)
git clone https://github.com/JonImmsWordpressDev/StrataWP.git
cd StrataWP

# Install all dependencies
pnpm install

# Link an example theme to your WordPress installation
# Replace /path/to/wordpress with your actual WordPress path
ln -s "$(pwd)/examples/basic-theme" /path/to/wordpress/wp-content/themes/stratawp-basic

# Start the dev server
cd examples/basic-theme
pnpm dev
```

**Why symlink?** This keeps your development files separate from WordPress and makes it easier to manage and update.

## Your First Theme

Let's create your first StrataWP theme from scratch!

### Step 1: Create the Theme

1. **Open your terminal and go to your projects folder**:

   ```bash
   cd ~/Projects
   ```

2. **Create your theme with the CLI**:

   ```bash
   npx create-stratawp my-first-theme
   ```

   The CLI will ask you some questions:
   - **Theme name**: "My First Theme"
   - **Description**: Your theme description
   - **Author**: Your name
   - **Template**: Choose **"Basic Theme"** (recommended for beginners)
   - **Link to WordPress**: Yes (it will show you detected sites to choose from)

   The CLI will copy the Basic Theme from bundled templates and customize it with your details!

3. **Navigate to your theme**:

   ```bash
   cd my-first-theme
   ```

   You're now in: `~/Projects/my-first-theme/`

You'll see this structure:

```
my-first-theme/
├── inc/                 # PHP components
│   ├── Components/      # Theme features (menus, assets, etc.)
│   └── functions.php    # Component loader
├── patterns/            # Block patterns
├── parts/              # Template parts (header, footer, etc.)
├── src/                # TypeScript/React source
│   ├── blocks/         # Gutenberg blocks
│   ├── scss/           # Styles
│   └── main.ts         # Entry point
├── templates/          # FSE templates
├── functions.php       # Theme entry point
├── readme.txt          # WordPress.org-style readme
├── screenshot.png      # 1200x900 theme screenshot
├── style.css           # Theme header
├── theme.json          # FSE configuration
├── package.json        # Dependencies and scripts
├── tsconfig.json       # TypeScript config
└── vite.config.ts      # Vite configuration
```

### Step 2: Activate Your Theme

Your theme is already linked to WordPress (if you selected a site during creation)!

1. **Activate in WordPress:**
   - Open your WordPress site in a browser
   - Go to `WordPress Admin → Appearance → Themes`
   - Find "My First Theme"
   - Click "Activate"

2. **Start the development server:**

   ```bash
   cd my-first-theme
   pnpm dev
   ```

   **Important:** Keep this terminal window open! The dev server must run continuously for hot-reload to work.

**If you skipped linking during creation**, you can manually link it:

```bash
# Check where you are
pwd  # Should show: /Users/yourname/Projects/my-first-theme

# Link to WordPress
ln -s "$(pwd)" ~/Local\ Sites/mysite/app/public/wp-content/themes/my-first-theme
```

### Step 3: Make Your First Change

Let's customize the site title!

**Edit `templates/index.html`:**

```html
<!-- wp:template-part {"slug":"header","tagName":"header"} /-->

<!-- Add a custom heading -->
<!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group">
  <!-- wp:heading {"level":1,"textAlign":"center"} -->
  <h1 class="has-text-align-center">Welcome to My First Theme! 🎉</h1>
  <!-- /wp:heading -->
</div>
<!-- /wp:group -->

<!-- wp:query {"queryId":0,"query":{"perPage":10,"pages":0,"offset":0}} -->
<!-- ... rest of template -->
```

**Save the file.** Your browser will automatically reload and show the changes!

### Step 4: Add Custom Styles

**Edit `src/scss/_custom.scss`:**

```scss
// Custom styles for your theme
.wp-block-group {
  padding: 4rem 0;

  h1 {
    color: var(--wp--preset--color--primary);
    font-size: 3rem;
    margin-bottom: 2rem;
  }
}
```

The styles will automatically compile and reload. No manual build step needed!

## Development Workflow

### Daily Development

Here's your typical day-to-day workflow:

```bash
# 1. Start development server (in your theme directory)
pnpm dev

# 2. Open WordPress in your browser
# http://localhost:8888 (or your local WordPress URL)

# 3. Make changes to your files
# - Edit templates in templates/
# - Edit styles in src/scss/
# - Create blocks in src/blocks/
# - Add components in inc/Components/

# 4. Watch your changes appear automatically!
```

### Hot Module Replacement (HMR)

StrataWP includes smart hot-reload:

- **CSS/SCSS changes**: Instant update (no page reload)
- **TypeScript/JavaScript**: Fast rebuild and reload
- **PHP changes**: Automatic page refresh
- **Template changes**: Instant preview

### Available Commands

```bash
# Development
pnpm dev              # Start dev server with hot-reload
pnpm build            # Build for production

# Code quality and review
pnpm lint:css         # Stylelint: nesting depth, specificity, custom-property names
pnpm review           # Theme review (approximates the WordPress.org guidelines)
pnpm ai:check         # Build, then review (the gate AI agents run)

# Browser tests (need a running site; see "Checking Your Theme" below)
pnpm test:e2e         # Cross-browser smoke tests
pnpm test:visual      # Opt-in screenshot comparison against recorded baselines
```

Themes created with `create-stratawp` include the CLI as a dev dependency, pinned to the version that created them. Run it from the theme folder with `pnpm stratawp --help` (or `npx stratawp --help`).

## Creating Components

StrataWP makes it easy to create different types of components with CLI commands.

**Using the CLI in your theme:**

```bash
# Navigate to your theme directory
cd ~/Projects/my-first-theme

# Use stratawp commands (the theme's own pinned CLI)
pnpm stratawp block:new hero --category=design
```

All CLI commands work directly in themes created with `create-stratawp`: the CLI is in the theme's dev dependencies, so every machine and CI run uses the same version. `npx stratawp` runs that same local copy.

### Create a Gutenberg Block

```bash
stratawp block:new hero --category=design
```

Every generated block is dynamic: `render.php` renders it on the server, and `save` returns `null`. This creates:

- `src/blocks/hero/block.json` - Block metadata
- `src/blocks/hero/index.tsx` - Registers the block (`edit` plus `save: () => null`)
- `src/blocks/hero/edit.tsx` - Edit component (the editor UI)
- `src/blocks/hero/render.php` - Front-end output, rendered on the server
- `src/blocks/hero/style.css` - Block styles

Add `--interactive` to also get `src/blocks/hero/view.ts`, a script module (`viewScriptModule` in `block.json`) with an Interactivity API store, plus the matching `data-wp-*` directives in `render.php`:

```bash
stratawp block:new accordion --interactive
```

**Example block:**

```tsx
// src/blocks/hero/edit.tsx
import { useBlockProps, RichText } from '@wordpress/block-editor'

export default function Edit({ attributes, setAttributes }) {
  const blockProps = useBlockProps()

  return (
    <div {...blockProps}>
      <RichText
        tagName="h1"
        value={attributes.heading}
        onChange={(heading) => setAttributes({ heading })}
        placeholder="Enter heading..."
      />
    </div>
  )
}
```

### Create a PHP Component

```bash
stratawp component:new Analytics --type=feature
```

This creates: `inc/Components/Analytics.php`

**Example component:**

```php
<?php
namespace MyTheme\Components;

use StrataWP\Core\ComponentInterface;

class Analytics implements ComponentInterface {
    public function init(): void {
        add_action('wp_head', [$this, 'add_analytics']);
    }

    public function add_analytics(): void {
        if (!is_user_logged_in()) {
            echo '<!-- Google Analytics -->';
        }
    }
}
```

### Create a Template

```bash
stratawp template:new about --type=page
```

This creates: `templates/about.html`

**Edit the template:**

```html
<!-- wp:template-part {"slug":"header"} /-->

<!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group">
  <!-- wp:heading {"level":1} -->
  <h1>About Us</h1>
  <!-- /wp:heading -->

  <!-- wp:paragraph -->
  <p>Your about page content here.</p>
  <!-- /wp:paragraph -->
</div>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer"} /-->
```

### Create a Template Part

```bash
stratawp part:new custom-header --type=header
```

This creates `parts/custom-header.html` (native blocks: site logo, site title and navigation) and registers it in `theme.json` `templateParts` with the `header` area. `--type=footer` uses the `footer` area; `sidebar`, `content` and `custom` use `uncategorized`.

### Create a Block Pattern

There is no pattern generator: add a PHP file to `patterns/` by hand, with a header comment. The slug must start with your theme's slug (the review checks this), for example `patterns/hero-banner.php`:

```php
<?php
/**
 * Title: Hero Banner
 * Slug: my-theme/hero-banner
 * Categories: featured
 * Description: A full-width hero banner with call-to-action
 */
?>

<!-- wp:cover {"url":"<?php echo esc_url(get_template_directory_uri()); ?>/assets/images/hero.jpg"} -->
<div class="wp-block-cover">
  <!-- wp:group -->
  <div class="wp-block-group">
    <!-- wp:heading {"level":1} -->
    <h1>Welcome to Our Site</h1>
    <!-- /wp:heading -->

    <!-- wp:buttons -->
    <div class="wp-block-buttons">
      <!-- wp:button -->
      <div class="wp-block-button">
        <a class="wp-block-button__link">Get Started</a>
      </div>
      <!-- /wp:button -->
    </div>
    <!-- /wp:buttons -->
  </div>
  <!-- /wp:group -->
</div>
<!-- /wp:cover -->
```

## Checking Your Theme

Everything here runs inside your theme folder. It mirrors the "Using StrataWP day to day" section of the [README](./README.md).

### Review it before you ship it

| Command         | What it checks                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------- |
| `pnpm review`   | A theme review that approximates the WordPress.org theme guidelines. Errors fail it; warnings are advice. |
| `pnpm lint:css` | Stylelint rules for nesting depth, specificity and custom-property names.                                 |
| `pnpm ai:check` | Builds the theme and runs the review, the same gate AI agents use.                                        |
| `pnpm test:e2e` | Cross-browser smoke tests against your running site.                                                      |

`pnpm review` is a helper, not a certification: passing it does not guarantee that WordPress.org accepts your theme. Every StrataWP theme (the three examples and the three templates) currently reports 0 errors and 0 warnings, and a freshly generated theme starts that way. Keep it that way: treat a new warning as something to fix, not to ignore. See [AI tooling](./docs/ai-tooling.md) for the rule list and the options (`--json`, `--strict`).

To run the smoke tests against your local site, install the test browser once, then point the tests at your site's address:

```bash
pnpm exec playwright install chromium
WP_BASE_URL=http://my-site.local pnpm test:e2e
```

### Screenshots, `screenshot.png` and `readme.txt`

Two files in your theme folder are part of what WordPress shows about your theme, and the review checks both:

- `screenshot.png` is the image under Appearance, Themes. It must be 1200x900 pixels (the size WordPress.org expects, so it stays sharp on high-density screens). Generated themes ship one at that size; replace it with a real screenshot of your design, at the same size.
- `readme.txt` is the WordPress.org-style readme. Its short description should match the `Description` in `style.css`. `create-stratawp` updates the name, description and author in `style.css` and `readme.txt`; it does not touch `screenshot.png`, so replace it with your own 1200x900 image.

To capture the pages of your running site (home and a 404 page at desktop and phone widths by default):

```bash
pnpm exec playwright install chromium     # once
pnpm exec stratawp-screenshots capture --base-url=http://my-site.local
```

The images land in `.stratawp/screenshots/` (add that folder to your `.gitignore`). Use `--routes=/,/blog` and `--widths=1280,390` to choose what to capture; `stratawp screenshots` runs the same command. Want a pass/fail visual check? `pnpm test:visual` compares pages against saved baseline images. It is opt-in, and the baselines are recorded on a CI runner through the "Visual (record or compare baselines)" workflow, not locally. See [AI tooling and visual checks](./docs/ai-tooling.md#screenshots-and-visual-checks).

### The Advanced template's companion plugin

The Advanced theme does not register content types itself, because the WordPress.org guidelines reserve `register_post_type` and `register_taxonomy` for plugins. The portfolio, team, testimonial and case-study types come from the `strata-advanced-content` plugin:

1. When you link the theme to a WordPress site, `create-stratawp` asks whether to install the plugin. Say yes and it is copied to `wp-content/plugins/strata-advanced-content`. It never overwrites an existing folder.
2. Activate it under `Plugins` in WordPress admin. Activation flushes the permalinks so the new content types work straight away.
3. Skipped it, or no site was linked? Copy the folder into `wp-content/plugins/` yourself. From the StrataWP repository it is `plugins/strata-advanced-content`; for `npx` users it is `templates/plugins/strata-advanced-content` inside the installed `@stratawp/cli` package (the installer prints the exact path).

The theme works without the plugin; those content types are simply absent.

## Building for Production

When you're ready to deploy:

### Step 1: Build Your Theme

```bash
# Run production build
pnpm build
```

This will:

- Compile and minify all TypeScript/JavaScript
- Process and minify all SCSS/CSS
- Generate optimized assets
- Create source maps
- Output to `dist/` directory

### Step 2: Test the Production Build

```bash
# Check that everything works
wp theme list
wp theme activate my-first-theme
```

Visit your site and test all functionality.

### Step 3: Deploy

**Option A: StrataWP deploy (recommended)**

The CLI uploads only what changed, keeps a local snapshot of the files it ships (`stratawp rollback:list` lists them), and on SSH hosts keeps a copy of the previous theme folder on the server (`stratawp rollback production` restores it), flushes caches and checks the site afterwards:

```bash
# From your theme directory
stratawp deploy:setup                  # one-time: host, credentials, remote path
stratawp deploy:test production        # check the connection
stratawp deploy production --dry-run   # preview what would be uploaded
stratawp deploy production             # deploy
```

See the [Deployment Guide](./docs/deployment/getting-started.md) for SFTP, FTP and SSH settings.

**Option B: Direct Upload**

1. Create a ZIP of your theme:

   ```bash
   # From your theme directory
   zip -r my-first-theme.zip . -x "node_modules/*" -x ".git/*" -x "*.log"
   ```

2. Upload via WordPress Admin:
   - Go to `Appearance → Themes → Add New → Upload Theme`
   - Select your ZIP file
   - Click "Install Now"

**Option C: Git checkout on the server (manual)**

StrataWP has no Git deployer yet (`stratawp deploy:setup` lists Git, but it cannot be chosen). If your server has Node and pnpm, you can deploy by hand:

```bash
# Push to your repository
git add .
git commit -m "Production build"
git push origin main

# On your server
cd /path/to/wordpress/wp-content/themes
git clone your-repo-url my-first-theme
cd my-first-theme
pnpm install
pnpm build
```

### Production Checklist

- [ ] Run `pnpm build` successfully
- [ ] Run `pnpm review` and fix anything it reports
- [ ] Test on staging environment
- [ ] Check all pages render correctly
- [ ] Test forms and interactive features
- [ ] Verify images and assets load
- [ ] Check mobile responsiveness
- [ ] Test in different browsers
- [ ] Review console for errors
- [ ] Check page load times
- [ ] Validate HTML/CSS

### Keeping Site Editor edits

Once the site is live, people may change templates, parts or styles in the Site Editor. WordPress keeps those changes in the database, and they override your theme files: a fixed `templates/single.html` you deploy stays invisible while a Site Editor copy of `single` exists. Bake brings those edits back into your files and then removes the database copies:

```bash
stratawp bake:plan production     # read-only: what differs between the site and your theme
stratawp bake production          # write the edits you want to keep into your theme files
git add templates/ parts/ theme.json .stratawp-bake.json && git commit -m "Bake Site Editor edits"
stratawp bake:clear production    # remove the database copies (asks first)
```

Bake asks about each item: keep the Site Editor version, or keep your file. See [Bake Site Editor edits into the theme](./docs/deployment/getting-started.md#bake-site-editor-edits-into-the-theme) for the full walkthrough.

## Advanced Features

### Component Explorer

Browse all your components visually:

The explorer is an optional add-on. Install it in your theme first:

```bash
pnpm add -D @stratawp/explorer

# Launch component browser
stratawp explorer

# Opens at http://localhost:3000
```

Features:

- View all blocks, components, patterns
- Test with different attributes
- Preview on Mobile/Tablet/Desktop
- View source code
- Copy code snippets

### Headless WordPress

Build decoupled apps with React/Next.js:

```bash
# Install headless package
pnpm add @stratawp/headless

# Create Next.js app
npx create-next-app my-headless-site
cd my-headless-site
pnpm add @stratawp/headless
```

**Use in Next.js:**

```typescript
// lib/wordpress.ts
import { WordPressClient } from '@stratawp/headless'

export const wordpress = new WordPressClient({
  baseUrl: process.env.WORDPRESS_URL!,
})

// app/blog/page.tsx
import { wordpress } from '@/lib/wordpress'

export default async function BlogPage() {
  const { data: posts } = await wordpress.getPosts()

  return (
    <div>
      {posts.map(post => (
        <article key={post.id}>
          <h2>{post.title.rendered}</h2>
        </article>
      ))}
    </div>
  )
}
```

### Design System Integration

Add Tailwind CSS or UnoCSS:

```bash
# Setup Tailwind
stratawp design-system:setup tailwind

# Or UnoCSS
stratawp design-system:setup unocss
```

Your design system will automatically sync with `theme.json` for WordPress preset colors, spacing, and typography.

## Troubleshooting

### Common Issues

#### Port Already in Use

**Problem:** `Error: Port 3000 is already in use`

**Solution:**

```bash
# Use a different port
pnpm dev --port 3001
```

#### Build Fails

**Problem:** `Build failed with errors`

**Solution:**

```bash
# Clear cache and rebuild
rm -rf node_modules dist .vite
pnpm install
pnpm build
```

#### Hot Reload Not Working

**Problem:** Changes don't appear automatically

**Solution:**

1. Check that dev server is running: `pnpm dev`
2. Clear browser cache (Cmd/Ctrl + Shift + R)
3. Check browser console for errors
4. Restart dev server

#### TypeScript Errors

**Problem:** `TS2307: Cannot find module`

**Solution:**

```bash
# Reinstall dependencies
rm -rf node_modules
pnpm install

# Check TypeScript config
pnpm exec tsc --noEmit
```

#### WordPress Not Finding Theme

**Problem:** Theme doesn't appear in WordPress admin

**Solution:**

1. Check symlink is correct:
   ```bash
   ls -la /path/to/wordpress/wp-content/themes/
   ```
2. Ensure `style.css` has proper headers
3. Check file permissions

#### Styles Not Loading

**Problem:** CSS changes don't appear

**Solution:**

1. Check SCSS files have no syntax errors
2. Clear WordPress cache (if using caching plugin)
3. Hard refresh browser (Cmd/Ctrl + Shift + R)
4. Check `dist/` directory exists

#### Deploy Commands Not Found

**Problem:** `unknown command 'deploy'` or other new commands missing

**Solution:**

If you're working with the StrataWP repository and pulled the latest changes, you need to update the globally installed CLI:

```bash
# From the StrataWP repository root
cd packages/cli

# Build the CLI
pnpm build

# Install globally (updates the stratawp command)
npm install -g .

# Verify the update
stratawp --help
```

**Why this happens:** The `stratawp` command installed globally on your system points to a specific build. When you pull new features from the repository, you need to rebuild and reinstall the CLI to use them.

### Getting Help

**Resources:**

- **Documentation**: https://github.com/JonImmsWordpressDev/StrataWP#readme
- **Issues**: https://github.com/JonImmsWordpressDev/StrataWP/issues
- **Discussions**: https://github.com/JonImmsWordpressDev/StrataWP/discussions

**Before Asking for Help:**

1. Check this guide's troubleshooting section
2. Search existing GitHub issues
3. Review package READMEs in `packages/`
4. Check browser console for errors
5. Try with a fresh installation

**When Asking for Help, Include:**

- Node.js version: `node --version`
- pnpm version: `pnpm --version`
- WordPress version
- Error message (full stack trace)
- Steps to reproduce
- What you've already tried

## Next Steps

### Learn More

**Beginner:**

1. ✅ Complete this guide
2. Explore example themes in `examples/`
3. Read block creation guide: `packages/cli/README.md`
4. Try creating your first custom block
5. Customize an existing pattern

**Intermediate:**

1. Learn PHP component system
2. Create custom post types
3. Add Gutenberg blocks with controls
4. Integrate third-party APIs
5. Set up testing with `@stratawp/testing`

**Advanced:**

1. Build headless apps with `@stratawp/headless`
2. Contribute to StrataWP core
3. Build custom Vite plugins
4. Create advanced block patterns

### Example Projects

**Blog Theme:**

- Custom post types (Portfolio, Testimonials)
- Blog layouts with sidebar
- Category and tag archives
- Author pages
- Search functionality

**Business Theme:**

- Services section with custom blocks
- Team member showcase
- Contact forms
- Testimonial sliders
- Portfolio grid

**E-Commerce Theme:**

- WooCommerce integration
- Product showcases
- Category grids
- Cart and checkout customization
- Product quick view

**Headless Blog:**

- Next.js frontend
- WordPress backend
- API integration
- SEO optimization
- Image optimization

### Resources

**WordPress:**

- [Block Editor Handbook](https://developer.wordpress.org/block-editor/)
- [Theme Handbook](https://developer.wordpress.org/themes/)
- [REST API Handbook](https://developer.wordpress.org/rest-api/)

**StrataWP:**

- [Main README](./README.md)
- [Testing Guide](./packages/testing/README.md)
- [Headless WordPress](./packages/headless/README.md)
- [Component Explorer](./packages/explorer/README.md)

**Tools:**

- [Vite Documentation](https://vitejs.dev/)
- [TypeScript Handbook](https://www.typescriptlang.org/docs/)
- [React Documentation](https://react.dev/)
- [pnpm Documentation](https://pnpm.io/)

## Quick Reference

### Essential Commands

```bash
# Create new theme
npx create-stratawp my-theme

# Development
pnpm dev                    # Start dev server
pnpm build                  # Build for production

# Generate components
npx stratawp block:new <name>
npx stratawp component:new <name>
npx stratawp template:new <name>
npx stratawp part:new <name>

# Component Explorer
npx stratawp explorer           # Launch browser

# Quality and testing
pnpm review                 # Theme review
pnpm lint:css               # Stylelint
pnpm test:e2e               # Smoke tests against your running site

# Deploy and keep Site Editor edits
stratawp deploy production      # Deploy (snapshot first)
stratawp bake:plan production   # What differs between the site and the theme
stratawp bake production        # Bake Site Editor edits into theme files
stratawp bake:clear production  # Remove the baked database copies

```

### File Locations

| What           | Where             |
| -------------- | ----------------- |
| Blocks         | `src/blocks/`     |
| Styles         | `src/scss/`       |
| PHP Components | `inc/Components/` |
| Templates      | `templates/`      |
| Template Parts | `parts/`          |
| Patterns       | `patterns/`       |
| Theme Config   | `theme.json`      |
| Build Output   | `dist/`           |

### Important Files

- `functions.php` - Theme entry point
- `style.css` - Theme metadata
- `theme.json` - FSE configuration
- `vite.config.ts` - Build configuration
- `tsconfig.json` - TypeScript settings
- `package.json` - Dependencies and scripts

---

**Congratulations!** 🎉 You're now ready to build amazing WordPress themes with StrataWP. Start building, experiment, and don't hesitate to ask for help in the GitHub Discussions if you get stuck.

Happy coding! 🚀
