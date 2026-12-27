# Font Management in StrataWP

StrataWP provides flexible font management with three loading modes to suit different performance and privacy requirements. The Fonts component is off until a mode is saved under **Settings > StrataWP Typography**.

## How the Fonts Reach the Editor and the Front End

When a mode is enabled, the Fonts component adds the chosen fonts to the theme's `theme.json` data (the `wp_theme_json_data_theme` filter), so the block editor canvas and the front end use the same fonts:

- Two font family presets, `stratawp-heading` and `stratawp-body`, are added next to the theme's own families.
- Body text uses `stratawp-body` and headings use `stratawp-heading`. A saved base font size and line height apply to the body.
- `--font-heading` and `--font-body` are set to the two presets, for SCSS that reads them.

## Font Loading Modes

### 1. Google Fonts API

Loads fonts directly from Google's servers. Easy to set up with curated pairings.

When the settings are saved, StrataWP fetches the Google stylesheet once and stores its font faces, so the presets carry the font files' URLs in `fontFace`. Until that succeeds (or if it fails), the Google stylesheet is enqueued on `enqueue_block_assets`, which covers the front end and the editor canvas.

**Pros:**

- No configuration needed
- Access to all Google Fonts
- Curated font pairings available

**Cons:**

- External HTTP requests
- Creates network dependency chain (Lighthouse warning)
- Privacy concerns (Google tracking)

### 2. Self-Hosted (Recommended for Performance)

Fonts are bundled with your theme. Best for Lighthouse scores and GDPR compliance.

The presets get a `fontFace` for each matching file in the theme's `assets/fonts` folder (a child theme's file wins over the parent's):

- `<family-slug>.woff2`: a variable font covering the selected weights
- `<family-slug>-<weight>.woff2` and `<family-slug>-<weight>-italic.woff2`

For example, `assets/fonts/playfair-display-700.woff2`. Without files the presets name the family only, and the faces come from your own CSS (for example `@fontsource`, below). Change the faces with the `stratawp_font_faces` filter (`$faces`, `$family`, `$mode`).

**Pros:**

- No external requests
- Eliminates "Network dependency tree" Lighthouse warnings
- Better privacy (no Google tracking)
- Faster loading (fonts bundled with CSS)
- GDPR compliant

**Cons:**

- Requires manual font installation
- Slightly larger theme file size

### 3. Disabled

No font loading and no `theme.json` changes. Full manual control. This is the default until a mode is saved.

## Adding a Google Font with the CLI

`stratawp fonts:add` self-hosts a Google Fonts family in one step. Run it in the theme folder:

```bash
stratawp fonts:add Inter --weights 400,700
stratawp fonts:add "Playfair Display" --weights 400,700 --styles normal,italic
stratawp fonts:add Lobster --fallback cursive
```

It downloads the `woff2` files from Google Fonts (https only, at most 5 MiB a file and 25 MiB a run) into `assets/fonts/`, named the way the self-hosted mode above looks them up: `<slug>.woff2` (and `<slug>-italic.woff2`) when the family is a variable font, with a weight range such as `400 700`, otherwise `<slug>-<weight>.woff2` and `<slug>-<weight>-italic.woff2`. The default subset is `latin`; with more than one `--subsets` value the subset follows the slug (`inter-latin-ext.woff2`) and each face gets its `unicodeRange`.

It also saves the family's licence as `assets/fonts/LICENSE-<Family>.txt`, from the family's folder in the [google/fonts](https://github.com/google/fonts) repository (OFL, Apache or UFL, whichever the family has), and warns when it finds none: add the licence yourself then.

The preset's `fontFamily` ends in a generic family. Without `--fallback` it follows the family's `category` in the google/fonts `METADATA.pb`, next to the licence: `SERIF` gives `serif`, `SANS_SERIF` `sans-serif`, `MONOSPACE` `monospace` and `HANDWRITING` `cursive`. A `DISPLAY` family, or one whose category cannot be read, gets `sans-serif` and a warning.

The family goes into `theme.json` `settings.typography.fontFamilies` with a `fontFace` entry per file (`fontDisplay: swap`, `file:./assets/fonts/...` sources only), so the editor and the front end load the same files. A family with the same slug keeps its name and stack, and its other faces. When the theme has a `tokens/` folder, the family is written to the font family token instead and `theme.json` is regenerated from the tokens.

Everything is downloaded before anything is written, so a failed download changes nothing. Running it again changes nothing. A font or licence file that already exists with different bytes is refused unless you pass `--force`.

## Setting Up Self-Hosted Fonts

### Step 1: Install @fontsource Packages

In your theme directory, install the fonts you need:

```bash
# Install fonts via pnpm
pnpm add @fontsource/spectral @fontsource/manrope @fontsource/fira-code

# Or via npm
npm install @fontsource/spectral @fontsource/manrope @fontsource/fira-code
```

Find available fonts at [fontsource.org](https://fontsource.org/).

### Step 2: Create Font SCSS Partial

Create `src/scss/_fonts.scss`:

```scss
/**
 * Self-Hosted Fonts
 *
 * Using @fontsource for better performance:
 * - No external requests to fonts.googleapis.com
 * - Eliminates network dependency chain in Lighthouse
 * - Fonts bundled with theme assets
 */

// Spectral (serif) - for headings
@import '@fontsource/spectral/400.css';
@import '@fontsource/spectral/600.css';
@import '@fontsource/spectral/700.css';

// Manrope (sans-serif) - for body text
@import '@fontsource/manrope/300.css';
@import '@fontsource/manrope/400.css';
@import '@fontsource/manrope/500.css';
@import '@fontsource/manrope/600.css';
@import '@fontsource/manrope/700.css';

// Fira Code (monospace) - for code blocks
@import '@fontsource/fira-code/400.css';
@import '@fontsource/fira-code/600.css';
```

### Step 3: Import in Main SCSS

Update `src/scss/main.scss`:

```scss
// Self-hosted fonts (import first)
@import 'fonts';

// Variables & CSS Custom Properties
@import 'variables';

// ... rest of imports
```

### Step 4: Define CSS Variables

Update `src/scss/_variables.scss`:

```scss
:root {
  // Typography - Self-hosted fonts via @fontsource
  --font-heading: 'Spectral', Georgia, 'Times New Roman', serif;
  --font-body: 'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --font-mono: 'Fira Code', 'SF Mono', Monaco, Consolas, monospace;
}
```

### Step 5: Update theme.json

Add fonts to `theme.json` for WordPress editor:

```json
{
  "settings": {
    "typography": {
      "fontFamilies": [
        {
          "fontFamily": "'Spectral', Georgia, serif",
          "name": "Spectral",
          "slug": "spectral"
        },
        {
          "fontFamily": "'Manrope', sans-serif",
          "name": "Manrope",
          "slug": "manrope"
        },
        {
          "fontFamily": "'Fira Code', monospace",
          "name": "Fira Code",
          "slug": "fira-code"
        }
      ]
    }
  }
}
```

### Step 6: Configure StrataWP

Either set via WordPress admin:

- Go to **Settings > StrataWP Typography**
- Select **Self-Hosted** under Font Loading Mode

Or programmatically in `functions.php`:

```php
// Force self-hosted mode via filter
add_filter('stratawp_font_loading_mode', function() {
    return \StrataWP\Components\Fonts::MODE_SELF_HOSTED;
});
```

Or disable the Fonts component entirely:

```php
// In functions.php, remove Fonts from components array
$theme = new Theme([
    new Setup(),
    new Assets(),
    new Blocks(),
    new Performance(),
    // new Fonts(), // Disabled - using self-hosted fonts
]);
```

### Step 7: Build Theme

```bash
pnpm build
```

Fonts will be bundled into `dist/fonts/` and included in your CSS.

## Programmatic Control

### Using Filters

```php
// Force a specific mode
add_filter('stratawp_font_loading_mode', function($mode) {
    return 'self-hosted'; // or 'google-api' or 'disabled'
});
```

### Checking Mode in Templates

```php
$fonts = strata_basic()->get_component('fonts');

if ($fonts->is_self_hosted()) {
    // Self-hosted mode
}

if ($fonts->is_disabled()) {
    // Fonts component disabled
}

$mode = $fonts->get_font_loading_mode();
// Returns: 'google-api', 'self-hosted', or 'disabled'
```

## Performance Comparison

| Metric             | Google Fonts API       | Self-Hosted |
| ------------------ | ---------------------- | ----------- |
| External Requests  | 2+ (CSS + fonts)       | 0           |
| Lighthouse Warning | Yes (dependency chain) | No          |
| First Load         | Slower                 | Faster      |
| Cached Load        | Similar                | Similar     |
| Privacy            | Google tracking        | No tracking |

## Troubleshooting

### Fonts Not Loading

1. Check that `@fontsource` packages are installed
2. Verify imports in `_fonts.scss`
3. Rebuild the theme: `pnpm build`
4. Check browser DevTools Network tab for 404s

### Lighthouse Still Shows Warning

1. Ensure Font Loading Mode is set to "Self-Hosted"
2. Remove any remaining Google Fonts references in:
   - `functions.php` (check for `wp_enqueue_style` with fonts.googleapis.com)
   - `performance-optimization.php` (remove dns-prefetch/preconnect for Google)
3. Clear any caching plugins

### Editor Fonts Don't Match Frontend

With the Fonts component enabled, both use the `stratawp-heading` and `stratawp-body` presets. In self-hosted mode, put the font files in `assets/fonts` (see Self-Hosted above) so the presets carry their faces. With the component disabled, add your fonts to `theme.json` (see Step 5 above).
