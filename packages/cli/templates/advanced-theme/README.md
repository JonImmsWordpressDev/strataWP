# StrataWP Advanced Theme

An advanced Block Theme (FSE) built on the StrataWP design system, showcasing the StrataWP framework with modern development tools and advanced features. Perfect for complex sites, agencies, and production use.

## Content types come from a companion plugin

The portfolio, team, testimonial and case-study content types are registered by the `strata-advanced-content` companion plugin, not by the theme, so they survive a theme switch. Without the plugin the theme still works; the portfolio and team blocks render nothing.

`create-stratawp` offers to install the plugin when it links this theme to a local WordPress site. To install it manually, copy the plugin folder into `wp-content/plugins` and activate it under Plugins. In the StrataWP repository the folder is `plugins/strata-advanced-content`; if you used `npx create-stratawp`, it is `templates/plugins/strata-advanced-content` inside the installed `@stratawp/cli` package (the installer prints the exact path).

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
   ln -s "$(pwd)/examples/advanced-theme" /path/to/wordpress/wp-content/themes/stratawp-advanced
   ```

4. **Activate in WordPress Admin:**
   - Go to Appearance → Themes
   - Activate "StrataWP Advanced Theme"

5. **Start the development server:**
   ```bash
   cd examples/advanced-theme
   pnpm dev
   ```

### Alternative: Direct Installation

If you prefer to work directly in `wp-content/themes/`:

1. Clone directly into themes:

   ```bash
   cd wp-content/themes
   git clone https://github.com/JonImmsWordpressDev/StrataWP.git stratawp
   cd stratawp/examples/advanced-theme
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

### File Structure

```
advanced-theme/
├── theme.json              # Design system v3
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

### Colors

Edit `theme.json` to customize the color palette:

- Base (background)
- Contrast (text)
- Primary (brand color)
- Secondary (accent)
- Neutral (borders, backgrounds)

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
