<?php
/**
 * Fixture theme for e2e/module-chunks/module-chunks.spec.ts.
 *
 * Boots core from the wp-env mapping of packages/core with only the Assets
 * component, so the page loads the hand-written entry in dist/ and the
 * shared chunk it imports, exactly as core registers them for a real build.
 *
 * @package StrataWPChunkFixture
 */

require_once WP_CONTENT_DIR . '/stratawp-core/autoload.php';

add_action(
	'after_setup_theme',
	static function (): void {
		$theme = new \StrataWP\Theme(
			array(
				new \StrataWP\Components\Assets(),
			)
		);
		$theme->initialize();
	},
	1
);
