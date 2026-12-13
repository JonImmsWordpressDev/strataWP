<?php
/**
 * Blocks Component
 *
 * @package StrataWP
 */

namespace StrataWP\Components;

use StrataWP\ComponentInterface;

/**
 * Block registration and management
 */
class Blocks implements ComponentInterface {
	/**
	 * Name of the function older generated files declare.
	 *
	 * @var string
	 */
	protected string $legacy_function = 'StrataWP\Blocks\register_blocks';

	/**
	 * Whether the legacy registration function has already been called.
	 *
	 * Static because the legacy function is global: once defined, any
	 * Blocks instance would otherwise call it again.
	 *
	 * @var bool
	 */
	private static bool $legacy_registered = false;

	/**
	 * {@inheritdoc}
	 */
	public function get_slug(): string {
		return 'blocks';
	}

	/**
	 * {@inheritdoc}
	 */
	public function initialize(): void {
		add_action( 'init', array( $this, 'register_blocks' ) );
	}

	/**
	 * Register blocks
	 *
	 * Loads each active theme's `inc/blocks-generated.php` (parent first,
	 * then the child theme when one is active) and registers the blocks it
	 * lists from that theme's `dist/blocks/<name>` folder.
	 */
	public function register_blocks(): void {
		foreach ( $this->theme_roots() as $root ) {
			$this->register_from_root( $root );
		}
	}

	/**
	 * Theme directories that may ship blocks, parent first.
	 *
	 * @return string[]
	 */
	protected function theme_roots(): array {
		return array_unique( array( get_template_directory(), get_stylesheet_directory() ) );
	}

	/**
	 * Register the blocks listed by one theme's generated file.
	 *
	 * Current generated files return an array of block folder names. Older
	 * ones declare `StrataWP\Blocks\register_blocks()` and hook it on `init`,
	 * which never fires because `init` is already running; that function is
	 * called directly instead.
	 *
	 * @param string $root Theme directory.
	 */
	protected function register_from_root( string $root ): void {
		$blocks_file = $root . '/inc/blocks-generated.php';

		if ( ! file_exists( $blocks_file ) ) {
			return;
		}

		// Requiring a legacy file again would redeclare its function.
		$blocks = null;
		if ( ! function_exists( $this->legacy_function ) || ! $this->is_legacy_file( $blocks_file ) ) {
			$blocks = require $blocks_file;
		}

		if ( is_array( $blocks ) ) {
			foreach ( $blocks as $name ) {
				$block_dir = $root . '/dist/blocks/' . sanitize_file_name( (string) $name );

				if ( file_exists( $block_dir . '/block.json' ) ) {
					register_block_type( $block_dir );
				}
			}
			return;
		}

		if ( ! self::$legacy_registered && function_exists( $this->legacy_function ) ) {
			self::$legacy_registered = true;
			call_user_func( $this->legacy_function );
		}
	}

	/**
	 * Whether a generated file uses the old function-declaring format.
	 *
	 * @param string $blocks_file Path to the generated file.
	 */
	private function is_legacy_file( string $blocks_file ): bool {
		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Local theme file.
		$contents = file_get_contents( $blocks_file );

		return false !== $contents && str_contains( $contents, 'function register_blocks' );
	}
}
