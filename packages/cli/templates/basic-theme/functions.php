<?php
/**
 * StrataWP Basic Theme
 *
 * A demonstration of the StrataWP framework in action.
 *
 * @package StrataBasic
 */

// Minimum PHP version check
if ( version_compare( PHP_VERSION, '8.1', '<' ) ) {
	wp_die(
		esc_html__( 'This theme requires PHP 8.1 or higher.', 'strata-basic' ),
		esc_html__( 'PHP Version Error', 'strata-basic' )
	);
}

// Composer's autoloader, once you run `composer install`: StrataWP core from
// the stratawp/core package, this theme's inc/ classes and anything else you require.
if ( is_readable( __DIR__ . '/vendor/autoload.php' ) ) {
	require_once __DIR__ . '/vendor/autoload.php';
}

// StrataWP core also ships inside the theme at vendor/stratawp/core with its own
// autoloader, so the theme boots without Composer: a fresh scaffold, or a build
// from `stratawp bundle`. Composer installs of core v2.5.0 and earlier have no
// autoload.php; Composer's autoloader above loads those instead.
if ( is_readable( __DIR__ . '/vendor/stratawp/core/autoload.php' ) ) {
	require_once __DIR__ . '/vendor/stratawp/core/autoload.php';
	stratawp_autoload_psr4( 'StrataBasic\\', __DIR__ . '/inc/' );
}

use StrataWP\Theme;
use StrataWP\Components\Setup;
use StrataWP\Components\Assets;
use StrataWP\Components\Blocks;
use StrataWP\Components\BlockStyles;
use StrataWP\Components\Performance;
use StrataWP\Components\Accessibility;
use StrataWP\Components\CriticalCss;
use StrataWP\Components\Fonts;
use StrataWP\Components\ImageSizes;
use StrataWP\Components\Icons;
use StrataWP\Components\Updates;

/**
 * Initialize the theme
 */
function strata_basic_init(): void {
	// Create theme with custom components
	$theme = new Theme(
		array(
			new Setup(),
			new Assets(),
			new Blocks(),
			new BlockStyles(),
			new Performance(),
			new Accessibility(),
			new CriticalCss(),
			new Fonts(),
			// Serves the AVIF/WebP builds of the pattern images (src/images).
			new ImageSizes(),
			new Icons(),
			// GitHub release updates are off until you name your theme's own
			// repository, e.g. new Updates( 'your-org/your-theme', 'your-theme.zip' ).
			// Each release needs the zip and a <zip>.sha256 asset next to it.
			new Updates(),
		)
	);

	// Initialize theme
	$theme->initialize();

	// Store in global for easy access
	$GLOBALS['strata_basic_theme'] = $theme;
}

add_action( 'after_setup_theme', 'strata_basic_init', 1 );

/**
 * Preload the self-hosted Outfit font.
 *
 * Outfit is the heading and body font (theme.json). Preloading starts the
 * download with the HTML, so it is usually ready within font-display:
 * optional's short block period. If it is not, the page keeps the fallback
 * font instead of swapping late, which would re-wrap the hero heading and
 * shift the layout (#84).
 *
 * outfit.woff2 holds the Latin characters. Browsers fetch outfit-latin-ext.woff2
 * themselves on pages with letters such as ł, ő or ş; if your site's language
 * uses those, preload it here too.
 *
 * The block editor gets the same preload, so the font is already cached when
 * the editor canvas opens and writing looks like the site.
 */
function strata_basic_preload_font(): void {
	printf(
		'<link rel="preload" href="%s" as="font" type="font/woff2" crossorigin>' . "\n",
		esc_url( get_theme_file_uri( 'assets/fonts/outfit.woff2' ) )
	);
}

add_action( 'wp_head', 'strata_basic_preload_font', 1 );

add_action(
	'admin_head',
	static function (): void {
		$screen = get_current_screen();
		if ( $screen && $screen->is_block_editor() ) {
			strata_basic_preload_font();
		}
	},
	1
);

/**
 * Load WordPress's menu script when a visitor reaches for the menu button, not
 * on every page. Menus with submenus still load it with the page.
 */
add_filter( 'stratawp_lazy_navigation', '__return_true' );

/**
 * Get theme instance
 *
 * @return Theme
 */
function strata_basic(): Theme {
	return $GLOBALS['strata_basic_theme'] ?? Theme::instance();
}

/**
 * Theme activation
 */
function strata_basic_activate(): void {
	// Set default theme mods
	if ( ! get_theme_mod( 'strata_basic_setup_complete' ) ) {
		set_theme_mod( 'strata_basic_setup_complete', true );

		// Flush rewrite rules
		flush_rewrite_rules();
	}
}

add_action( 'after_switch_theme', 'strata_basic_activate' );

/**
 * Register pattern categories used by the bundled patterns
 */
function strata_basic_register_pattern_categories(): void {
	register_block_pattern_category(
		'strata-basic-page',
		array( 'label' => __( 'Pages', 'strata-basic' ) )
	);
	register_block_pattern_category(
		'strata-basic-pricing',
		array( 'label' => __( 'Pricing', 'strata-basic' ) )
	);
}

add_action( 'init', 'strata_basic_register_pattern_categories' );
