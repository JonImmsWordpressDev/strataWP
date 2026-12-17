# StrataWP Basic Theme

A professional Block Theme (FSE) built on the StrataWP design system, showcasing the StrataWP framework with modern development tools. Perfect for blogs, business sites, and learning StrataWP.

## Features

### StrataWP Design System

- Built on the theme's design system
- 50 professional patterns (headers, footers, heroes, CTAs, testimonials, pricing tables)
- Light and dark mode variants
- Responsive design system with fluid typography
- Comprehensive block styling

### Custom Typography Control

- Dual-mode system: Recommended font pairings or custom Google Fonts
- Select any Google Font for headings and body text
- Granular font weight control (100-900)
- Live preview in WordPress admin
- Settings → StrataWP Typography

### Block Theme (Full Site Editing)

- Visual Site Editor with drag-and-drop
- Edit templates and template parts in the admin
- Global styles and design system via theme.json v3
- Pattern-based template parts for easy customization

### Modern Development

- TypeScript + Vite build system
- Hot Module Replacement (HMR) with instant updates
- Modular SCSS architecture
- Custom Gutenberg blocks
- PHP Hot Reload

### Included Templates (9)

- Home page
- Index (blog listing)
- Single post
- Page
- Archive
- Search
- 404 error page
- Blank (no header/footer)
- No Title (page without title)

### Template Parts

- Header (references header patterns)
- Footer (references footer patterns)

### Patterns (50)

The bundled patterns:

- **Headers**: default, notification bar (+ dark variants)
- **Footers**: default, mega, stacked, three-columns (+ dark variants)
- **Heroes**: one-column, two-columns
- **CTAs**: button, stacked (+ dark variants)
- **Content**: boxes (2/3 columns), portfolio, posts (grid/list)
- **Testimonials**: default, with images (+ dark variants)
- **Pricing**: tables with 2/3/4 columns (+ dark variants)
- **Team**: four-columns layout
- **Pages**: complete page patterns (home, about, pricing, link)

### Accessibility

- WCAG 2.1 compliant
- Proper ARIA labels
- Keyboard navigation
- Touch-friendly (48px minimum targets)

## Installation

### Recommended: Symlink Setup

1. **Clone the repository OUTSIDE your WordPress themes directory:**

   ```bash
   cd ~/projects  # or wherever you keep projects
   git clone https://github.com/JonImmsWordpressDev/StrataWP.git
   cd StrataWP
   ```

2. **Install dependencies:**

   ```bash
   composer install
   pnpm install
   ```

3. **Create a symlink to your WordPress installation:**

   ```bash
   # Replace /path/to/wordpress with your actual WordPress path
   ln -s "$(pwd)/examples/basic-theme" /path/to/wordpress/wp-content/themes/stratawp-basic
   ```

4. **Activate in WordPress Admin:**
   - Go to Appearance → Themes
   - Activate "StrataWP Basic Theme"

5. **Start the development server:**
   ```bash
   cd examples/basic-theme
   pnpm dev
   ```

### Alternative: Direct Installation

If you prefer to work directly in `wp-content/themes/`:

1. Clone directly into themes:

   ```bash
   cd wp-content/themes
   git clone https://github.com/JonImmsWordpressDev/StrataWP.git stratawp
   cd stratawp/examples/basic-theme
   ```

2. Install and activate as above

**Note:** The symlink approach is recommended as it keeps your development files separate from WordPress.

## Editing the Theme

### Using the Site Editor

1. Go to **Appearance → Editor**
2. Edit templates, template parts, and styles visually
3. Changes save automatically

### Custom Development

```bash
pnpm dev    # Start dev server with HMR
pnpm build  # Build for production
```

### Critical CSS

The theme loads the core `CriticalCss` component. When `dist/critical/critical.css` exists, it inlines that file in `<head>` and loads the main stylesheet without blocking render; without the file, the stylesheet loads as usual. Generate the file after each build, against a site running this theme (local or staging):

```bash
pnpm build
stratawp critical --url http://localhost:8888/ --url http://localhost:8888/blog/
```

`stratawp critical` fetches each page, keeps the rules of the built stylesheet that the page uses (with [beasties](https://github.com/danielroe/beasties), no browser needed), merges them in source order and writes the minified result to `dist/critical/critical.css`. Pass the pages people land on most; with no `--url` it uses `WP_BASE_URL`, then `http://localhost:8888/`. Rebuild the file whenever the CSS or the templates change, so it does not go stale.

### File Structure

```
basic-theme/
├── theme.json              # Design system v3
├── tokens/                 # Design tokens (DTCG): palette, type and spacing presets
├── style.css               # Theme metadata
├── functions.php           # Theme setup + Vite integration
├── templates/              # Block templates (9 HTML files)
│   ├── front-page.html
│   ├── index.html
│   ├── single.html
│   ├── page.html
│   ├── archive.html
│   ├── search.html
│   ├── 404.html
│   ├── blank.html
│   └── no-title.html
├── parts/                  # Template parts (HTML)
│   ├── header.html         # References header pattern
│   └── footer.html         # References footer pattern
├── patterns/               # Reusable patterns ((50 PHP files))
│   ├── header-*.php
│   ├── footer-*.php
│   ├── hero-*.php
│   ├── cta-*.php
│   └── ... (more patterns)
├── src/
│   ├── blocks/            # Custom Gutenberg blocks
│   ├── scss/              # Modular SCSS
│   │   ├── main.scss      # Main entry point
│   │   ├── _variables.scss
│   │   ├── _reset.scss
│   │   ├── _typography.scss
│   │   ├── _base.scss     # Shared with the editor canvas
│   │   ├── editor.scss    # Editor canvas entry
│   │   ├── _utilities.scss
│   │   └── ...
│   └── js/                # TypeScript/JavaScript
│       └── main.ts
├── inc/                   # PHP includes
└── vite.config.ts         # Vite configuration
```

## Customization

### Typography

1. Go to **Settings → StrataWP Typography**
2. Choose between:
   - **Recommended Pairings**: Curated font combinations
   - **Custom Fonts**: Select any Google Font for headings and body
3. Select font weights (100-900) for performance
4. See live preview and save

### Colors, Font Sizes, Font Families and Spacing

These presets come from the design token files in `tokens/` (W3C DTCG, so Tokens Studio can open them), not from hand edits to `theme.json`. Edit the tokens, and `pnpm dev` / `pnpm build` regenerate those lists in `theme.json` (or run `stratawp tokens`); every other part of `theme.json` stays as you wrote it. The palette:

- Base (background)
- Contrast (text)
- Primary (brand color)
- Secondary (accent)
- Neutral (borders, backgrounds)

`tokens/color.json` also lists the foreground/background pairs the theme uses, and generation warns when one falls below WCAG AA contrast. See [docs/design-tokens.md](https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/design-tokens.md).

### Patterns

- Swap header/footer patterns by editing `parts/header.html` or `parts/footer.html`
- Change pattern slug to use different header/footer styles
- Insert patterns anywhere through the WordPress editor

## StrataWP core

The theme ships StrataWP core in `vendor/stratawp/core`, so it boots without Composer. `composer.json` also requires the `stratawp/core` package (from the read-only [stratawp-core](https://github.com/JonImmsWordpressDev/stratawp-core) mirror), so `composer install` replaces that copy with a core release, and this updates it:

```bash
composer update stratawp/core
```

`stratawp bundle` puts core into the production bundle either way. A child theme of this theme should use the same core release: both register the same `StrataWP\` classes, and PHP loads each class only once.

## Quality

This theme currently reports **0 errors and 0 warnings** in the StrataWP theme review (`pnpm review`), and that is expected to stay true. It ships a 1200x900 `screenshot.png` (the size WordPress.org expects) and a `readme.txt` whose short description matches `style.css`. The review approximates the WordPress.org theme guidelines; it is not a certification.

## Requirements

- PHP 8.1+
- WordPress 6.7+
- Node.js 22.12+
- Composer
- pnpm (recommended) or npm

## Credits

- **Design System**: StrataWP
- **Framework**: StrataWP by Jon Imms
- **Inspired by**: a prior-art WordPress starter theme (GPL), Next.js, Vite

## License

GPL-3.0-or-later

Built with StrataWP by Jon Imms
