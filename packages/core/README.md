# @stratawp/core

PHP framework for StrataWP WordPress themes.

## Features

- 🧩 **Component Architecture** - Modular, extensible theme structure
- 🎨 **Vite Asset Integration** - Seamless integration with Vite-built assets
- ⚡ **Performance Optimized** - Built-in performance enhancements
- 🔌 **Modern PHP** - PHP 8.1+ with strong typing
- 🧪 **Fully Tested** - Comprehensive test coverage

## Installation

```bash
composer require stratawp/core
```

## Usage

### Basic Theme Setup

```php
<?php
// functions.php

// Composer-free: themes from the StrataWP CLI ship core in vendor/stratawp/core.
// With core installed through Composer, require vendor/autoload.php instead.
require_once __DIR__ . '/vendor/stratawp/core/autoload.php';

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

Before WordPress installs the update (`upgrader_pre_download`), the component downloads the zip and the checksum through the WordPress HTTP API and refuses the update with a `WP_Error` if they do not match, or if the release has no checksum asset. A release without a zip asset falls back to GitHub's source zipball, which has no checksum and is therefore refused. For a private repository, define `STRATAWP_GITHUB_TOKEN`; it is only sent to `api.github.com`, never to the storage host a download redirects to. Release data is cached for 6 hours in the `stratawp_github_release` transient.

### Performance Component

Implements performance optimizations:

- Resource hints
- Script defer/async
- Remove WordPress bloat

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

## Requirements

- PHP 8.1+
- WordPress 6.0+
- Composer

## License

GPL-3.0-or-later
