/**
 * functions.php for the minimal template. It does not vendor StrataWP core,
 * so it carries a small loop that registers the blocks listed in
 * inc/blocks-generated.php from dist/blocks.
 */
export function buildMinimalFunctionsPhp(slug: string): string {
  return `<?php
/**
 * ${slug} theme functions
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// Load Vite assets
require_once get_template_directory() . '/inc/vite-assets.php';

// Register the blocks built into dist/blocks.
add_action( 'init', function () {
	$blocks_file = get_template_directory() . '/inc/blocks-generated.php';

	if ( ! file_exists( $blocks_file ) ) {
		return;
	}

	$blocks = require $blocks_file;

	if ( ! is_array( $blocks ) ) {
		return;
	}

	foreach ( $blocks as $name ) {
		$block_dir = get_template_directory() . '/dist/blocks/' . sanitize_file_name( (string) $name );

		if ( file_exists( $block_dir . '/block.json' ) ) {
			register_block_type( $block_dir );
		}
	}
} );
`
}
