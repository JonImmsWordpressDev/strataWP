<?php
/**
 * Setup Component
 *
 * @package StrataWP
 */

namespace StrataWP\Components;

use StrataWP\ComponentInterface;

/**
 * Theme setup and configuration
 */
class Setup implements ComponentInterface {
	/**
	 * {@inheritdoc}
	 */
	public function get_slug(): string {
		return 'setup';
	}

	/**
	 * {@inheritdoc}
	 */
	public function initialize(): void {
		add_action( 'after_setup_theme', array( $this, 'setup_theme' ) );
		add_action( 'after_setup_theme', array( $this, 'restrict_patterns' ) );
		add_action( 'after_setup_theme', array( $this, 'setup_content_width' ) );
		add_filter( 'render_block_core/page-list', array( $this, 'unwrap_menu_page_list' ), 10, 3 );
	}

	/**
	 * Put the pages of a menu in the menu's own list
	 *
	 * WordPress prints a Page List inside a Navigation block as a `<ul>` right
	 * inside the menu's `<ul>`, which is invalid and confuses screen readers. A
	 * site without a menu gets a Page List by default. Without its own `<ul>`
	 * the items join the menu's list.
	 *
	 * @param string               $content Rendered block.
	 * @param array<string, mixed> $block   Parsed block.
	 * @param object               $instance The block (a WP_Block).
	 * @return string
	 */
	public function unwrap_menu_page_list( string $content, array $block, object $instance ): string {
		// Only a Navigation block gives its children this context.
		if ( ! isset( $instance->context['showSubmenuIcon'] ) ) {
			return $content;
		}

		return preg_replace( '#^\s*<ul\b[^>]*>(.*)</ul>\s*$#s', '$1', $content ) ?? $content;
	}

	/**
	 * Setup theme features
	 */
	public function setup_theme(): void {
		// Text domain
		load_theme_textdomain( 'stratawp', get_template_directory() . '/languages' );

		// Editor styles: Assets registers the built stylesheets from the manifest.
		add_theme_support( 'editor-styles' );

		// Post thumbnails
		add_theme_support( 'post-thumbnails' );

		// HTML5 support
		add_theme_support(
			'html5',
			array(
				'search-form',
				'comment-form',
				'comment-list',
				'gallery',
				'caption',
				'style',
				'script',
			)
		);

		// Title tag
		add_theme_support( 'title-tag' );

		// Custom logo
		add_theme_support(
			'custom-logo',
			array(
				'height'      => 250,
				'width'       => 250,
				'flex-width'  => true,
				'flex-height' => true,
			)
		);

		// Responsive embeds
		add_theme_support( 'responsive-embeds' );

		// Block styles
		add_theme_support( 'wp-block-styles' );

		// Wide alignment
		add_theme_support( 'align-wide' );
	}

	/**
	 * Show editors only the theme's own patterns.
	 *
	 * Removes the core pattern library and stops the remote Pattern Directory
	 * from loading. Return false from `stratawp_theme_patterns_only` to keep both.
	 */
	public function restrict_patterns(): void {
		if ( ! apply_filters( 'stratawp_theme_patterns_only', true ) ) {
			return;
		}

		remove_theme_support( 'core-block-patterns' );
		add_filter( 'should_load_remote_block_patterns', '__return_false' );
	}

	/**
	 * Set content width from theme.json, filterable.
	 */
	public function setup_content_width(): void {
		$width = $this->content_size_from_theme_json() ?? 1200;

		$GLOBALS['content_width'] = (int) apply_filters( 'stratawp_content_width', $width );
	}

	/**
	 * Read settings.layout.contentSize in pixels from the child, then the parent theme.json.
	 *
	 * The files are read directly: wp_get_global_settings() would fill the
	 * theme.json cache before blocks register.
	 *
	 * @return int|null Pixels, or null when no pixel value is found.
	 */
	private function content_size_from_theme_json(): ?int {
		$paths = array(
			get_stylesheet_directory() . '/theme.json',
			get_template_directory() . '/theme.json',
		);

		foreach ( array_unique( $paths ) as $path ) {
			if ( ! file_exists( $path ) ) {
				continue;
			}

			$data = wp_json_file_decode( $path, array( 'associative' => true ) );
			$size = is_array( $data ) ? ( $data['settings']['layout']['contentSize'] ?? null ) : null;

			if ( null === $size ) {
				continue;
			}

			if ( is_string( $size ) && 1 === preg_match( '/^\d+(\.\d+)?px$/', $size ) ) {
				return (int) round( (float) $size );
			}

			return null;
		}

		return null;
	}
}
