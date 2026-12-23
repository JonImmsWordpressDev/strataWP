# @stratawp/core

PHP framework for StrataWP WordPress themes.

## Features

- 🧩 **Component Architecture** - Modular, extensible theme structure
- 🎨 **Vite Asset Integration** - Seamless integration with Vite-built assets
- ⚡ **Performance Optimized** - Built-in performance enhancements
- 🔌 **Modern PHP** - PHP 8.1+ with strong typing
- 🧪 **Fully Tested** - Comprehensive test coverage

## Installation

Every `v*` tag of the StrataWP repo publishes this package, unchanged, to the read-only mirror [JonImmsWordpressDev/stratawp-core](https://github.com/JonImmsWordpressDev/stratawp-core), which [Packagist](https://packagist.org/packages/stratawp/core) serves as `stratawp/core`.

### Themes from the StrataWP CLI

`npx create-stratawp` themes already require `stratawp/core` in `composer.json`, and also ship a copy of core in `vendor/stratawp/core`, so they boot before you run Composer. `composer install` swaps that copy for the release `composer.json` asks for and writes `composer.lock`. `create-stratawp` runs it for you when Composer is installed (not with `--skip-install`); update core with:

```bash
composer update stratawp/core
```

Composer only updates a single package when `composer.lock` exists. If the theme has none (Composer was missing when you scaffolded, you passed `--skip-install`, or the lock was never committed), run `composer install` first; `stratawp doctor` warns about a missing lock.

Themes without Composer keep working on the copy in `vendor/stratawp/core` and its Composer-free `autoload.php`. To update one, copy a newer `src/` and `autoload.php` over it (from the mirror, or from a newly scaffolded theme). `stratawp bundle` always puts core, with that autoloader, into the production bundle, and runs `composer install` first when `composer.json` requires `stratawp/core` but `vendor/` has no core yet (a fresh clone).

### Other themes

```bash
composer require stratawp/core:^3.0
```

A theme set up before `stratawp/core` was on Packagist has a `vcs` repository entry for the mirror in `composer.json`. It still works; remove it with `composer config --unset repositories.0` (or the entry's name) if you like.

Then load Composer's autoloader from `functions.php` (`require_once __DIR__ . '/vendor/autoload.php';`). Releases up to v2.5.0 have no `autoload.php`, so a theme on one of those loads core only through Composer's autoloader.

### Parent and child themes

Core's classes live in the plain `StrataWP\` namespace, and PHP loads each class only once. When a parent and a child theme both carry core, both register an autoloader for the same `StrataWP\` prefix, and whichever is asked first serves the class. WordPress loads the child's `functions.php` before the parent's, so the child's copy usually wins; Composer prepends its autoloader, so a parent on Composer can serve the classes the child had not loaded yet, and the two themes can run on a mix of two core versions. Keep both themes on the same core release (the same `stratawp/core` constraint, or the same vendored copy): a theme that needs a newer core than the other carries can fail with missing classes or methods. Core is not namespace-prefixed per theme.

## Usage

### Basic Theme Setup

```php
<?php
// functions.php

// With core installed through Composer.
if ( is_readable( __DIR__ . '/vendor/autoload.php' ) ) {
    require_once __DIR__ . '/vendor/autoload.php';
}
// Composer-free: the copy of core in vendor/stratawp/core.
if ( is_readable( __DIR__ . '/vendor/stratawp/core/autoload.php' ) ) {
    require_once __DIR__ . '/vendor/stratawp/core/autoload.php';
}

use StrataWP\Theme;

// Initialize theme
$theme = new Theme();
$theme->initialize();

// Access template tags
function my_theme() {
    return $theme->template_tags();
}
```

### Creating Custom Components

```php
<?php

namespace MyTheme\Components;

use StrataWP\ComponentInterface;

class CustomFeature implements ComponentInterface {
    public function get_slug(): string {
        return 'custom-feature';
    }

    public function initialize(): void {
        add_action( 'wp_head', [ $this, 'add_custom_code' ] );
    }

    public function add_custom_code(): void {
        // Your code here
    }
}
```

### Template Tags

```php
<?php
// In your template files

// Get theme instance
$theme = stratawp();

// Use template tags
$theme->template_tags()->some_method();
```

## Built-in Components

### Setup Component

Handles theme setup, features, and WordPress integrations.

### Assets Component

Manages Vite-built assets with proper enqueuing and dependencies.

### Blocks Component

Auto-registers Gutenberg blocks from Vite plugin.

### Headless Component (opt-in)

Not in the default list. Add `new \StrataWP\Components\Headless()` to expose each post's parsed blocks as a read-only `blocks` REST field on posts, pages and REST-enabled custom post types: block name, attributes (with the registered defaults applied), inner blocks, and the block's rendered HTML as a fallback. The field is only added to items the REST request can already read, and is empty for password-protected posts until the password is given.

- `stratawp_headless_block_attributes` (`$attributes, $block_name, $block`): drop attributes that should not be public.
- `stratawp_headless_post_types` (`$types`): change which post types get the field.

**Preview and revalidation.** Give it the frontend URL and a shared secret, as constructor arguments or as the `STRATAWP_HEADLESS_FRONTEND_URL` and `STRATAWP_HEADLESS_SECRET` constants in `wp-config.php`. Both are needed; without them nothing below is hooked.

```php
new \StrataWP\Components\Headless( 'https://www.example.com', STRATAWP_HEADLESS_SECRET );
```

- The editor's Preview button goes to `<frontend>/api/draft?token=...`. The token is `base64url(claims).base64url(HMAC-SHA256)` with the post's `id`, `type`, public `path` and an `exp` 5 minutes ahead. `createDraftModeRoute()` in `@stratawp/headless/next` verifies it.
- Publishing, updating, unpublishing and trashing a post sends a non-blocking `POST <frontend>/api/revalidate` with `{ event, id, type, slug, path, timestamp }` and an `X-StrataWP-Signature: sha256=<hex HMAC of the body>` header. `createRevalidateRoute()` verifies it. Draft saves, revisions and autosaves send nothing.
- `stratawp_headless_preview_path` / `stratawp_headless_revalidate_path`: change the frontend routes (defaults `/api/draft` and `/api/revalidate`).
- `stratawp_headless_preview_ttl` (`$seconds`): token lifetime.
- `stratawp_headless_webhook_payload` (`$payload, $post`): change the webhook body before it is signed.

### Updates Component (opt-in)

Offers new GitHub releases of the theme through WordPress's own theme update screen.

```php
new \StrataWP\Components\Updates( 'your-org/your-theme', 'your-theme.zip' );
```

With no repository it does nothing. Each release needs:

- A semantic version tag (`v1.2.0` or `1.2.0`), compared with the parent theme's `Version` header.
- The built theme zip as a release asset (the named asset, or else the first `.zip`).
- Its SHA-256 checksum as a second asset named `<zip name>.sha256`, in `sha256sum` format (`sha256sum your-theme.zip > your-theme.zip.sha256`) or a bare hex digest.

Before WordPress installs the update (`upgrader_pre_download`), the component downloads the zip and the checksum through the WordPress HTTP API and refuses the update with a `WP_Error` if they do not match, or if the release has no checksum asset. A release without a checksum asset is not offered at all. A release without a zip asset falls back to GitHub's source zipball, which has no checksum and is therefore refused. For a private repository, define `STRATAWP_GITHUB_TOKEN`; it is only sent to `api.github.com`, never to the storage host a download redirects to. Release data is cached for 6 hours in a transient per repository (`Updates::cache_key_for( 'owner/repo' )`, `stratawp_github_release_<md5 of the lowercase repository>`).

**Signed releases.** A checksum proves the download is intact, not who published it: anyone who can publish a release controls both files. To verify the publisher, give the component the base64 Ed25519 public key the release zips are signed with, as the third argument or through the `stratawp_update_public_key` filter (`$key, $repository`):

```php
new \StrataWP\Components\Updates( 'your-org/your-theme', 'your-theme.zip', 'BASE64_PUBLIC_KEY' );
```

Each release then also needs `<zip name>.sig`, the base64 detached Ed25519 signature of the zip. With a key configured the component fails closed: a release without a `.sig` asset is not offered, and an update whose signature is missing, unreadable or invalid (or whose configured key is not a 32-byte base64 key) is refused with a `WP_Error` before WordPress installs it. Signatures are checked with `sodium_crypto_sign_verify_detached` (PHP's sodium extension, or WordPress's bundled sodium_compat). Without a key, updates are checked against the checksum only, and the update notice on the Themes screen says so.

`node scripts/release-sign.mjs keygen` (in the StrataWP repository) prints a new key pair: the public key goes in the theme, the private key in the `STRATAWP_RELEASE_SIGNING_KEY` repository secret, which `release-theme.yml` uses to write and attach the `.sig` (it skips signing, with a warning, while the secret is not set). `node scripts/release-sign.mjs sign <zip>` signs by hand with the key in that environment variable.

### ImageSizes Component

In the default list. Tunes the `sizes` attribute of content images and post thumbnails, and serves the AVIF and WebP copies that the Vite plugin's image step writes next to each `src/images` file in `dist/images` (`hero.jpg` gets `hero.avif` and `hero.webp`), plus the narrower copies it writes for `srcset` (`hero-640w.jpg`, `hero-640w.avif`, `hero-640w.webp`; see the plugin's `images.widths` option).

**`strata_picture()` template tag.** Prints a built theme image, with a path relative to `dist/`:

```php
<?php strata_picture( 'images/hero.jpg', array( 'alt' => __( 'Our team', 'my-theme' ), 'sizes' => '100vw' ) ); ?>
```

It prints `<picture>` with an `image/avif` and an `image/webp` `<source>` for each sibling that exists, then the original as the `<img>`. When the build wrote width variants, each `<source>` and the `<img>` get a `srcset` with `w` descriptors (the variants narrower than the image, then the full-size file at its own width) and a `sizes`: the one you pass, else `(max-width: Npx) 100vw, Npx` with N the `width` you pass or the image's own width. With no siblings it prints the `<img>` alone, and with no built file it prints nothing. `alt` is the alternative text, and every other argument (`sizes`, `class`, `loading`, `decoding` and so on) becomes an `<img>` attribute. When neither `width` nor `height` is given, both are read from the file. `strata_get_picture()` returns the markup instead of printing it. The functions are defined when the component initializes.

**Image blocks.** On output (`render_block`), a `core/image` block whose `<img>` points at the theme's (or parent theme's) `dist/images/` is wrapped in `<picture>` with the same sources, when at least one sibling exists. With width variants, the `<img>` also gets a `srcset` (unless it has one), a `sizes` (unless it has one; capped at the block's fixed pixel width, else the image's own width) and the image's `width` and `height` (unless it has either). The saved block markup is not changed, so the editor never flags the block as invalid. To use it in a pattern, keep the image in `src/images` and point the block at the build:

```php
<figure class="wp-block-image"><img src="<?php echo esc_url( get_theme_file_uri( 'dist/images/hero.jpg' ) ); ?>" alt=""/></figure>
```

Images elsewhere (the media library, `assets/`, other sites) are left alone.

### Performance Component

Implements performance optimizations:

- Resource hints
- Script defer/async
- Remove WordPress bloat

**Navigation script on demand.** WordPress loads its navigation script and the Interactivity runtime (about 18 KB gzip) on every page with a responsive menu, though a menu without submenus uses them only when its overlay opens. Turn on `stratawp_lazy_navigation` to load them when a visitor hovers, touches or focuses the menu button:

```php
add_filter( 'stratawp_lazy_navigation', '__return_true' );
```

It needs WordPress 7.0 or later. The script still loads with the page when a menu has submenus or another script module needs the runtime.

## Architecture

StrataWP uses a component-based architecture inspired by a prior-art WordPress starter theme (GPL), modernized:

```
Theme
├── Component 1 (Setup)
├── Component 2 (Assets)
├── Component 3 (Blocks)
└── Component 4 (Performance)

Each component:
- Implements ComponentInterface
- Has a unique slug
- Initializes via hooks
- Can provide template tags
```

## Testing

- **Unit tests** (`tests/Unit`, Brain Monkey stubs, no WordPress): `composer install && composer test`.
- **Integration tests** (`tests/Integration`, the WordPress PHPUnit suite in wp-env): they boot `Theme`, register `Assets` from a Vite manifest and `Blocks` from `dist/blocks`, render `ImageSizes` `<picture>` output and run `Updates` through the HTTP API with a `pre_http_request` stub, against a fixture theme the bootstrap writes under `wp-content`. The WordPress suite needs PHPUnit 9, so they have their own Composer project. From the monorepo root:

  ```bash
  (cd packages/core/tests/Integration && composer install)
  pnpm exec wp-env start
  pnpm test:core:integration
  ```

  CI runs them on WordPress 6.7 and latest (`core-integration.yml`).

## Requirements

- PHP 8.1+
- WordPress 6.0+
- Composer

## License

GPL-3.0-or-later
