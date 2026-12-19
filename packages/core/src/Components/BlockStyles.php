<?php
/**
 * BlockStyles Component
 *
 * @package StrataWP
 */

namespace StrataWP\Components;

use StrataWP\AssetVersion;
use StrataWP\ComponentInterface;

/**
 * Block styles and per-block core CSS, loaded in both the editor and the front end
 *
 * Registers the framework's block styles (with their CSS inline, so the
 * editor canvas and the front end get the same rules) and enqueues each
 * theme's `assets/css/blocks/core/<block>.css` with wp_enqueue_block_style(),
 * which WordPress loads only with the block and in the editor canvas too.
 */
class BlockStyles implements ComponentInterface {
	/**
	 * Folder, relative to a theme root, that holds per-block core CSS.
	 *
	 * @var string
	 */
	protected string $core_css_dir = '/assets/css/blocks/core';

	/**
	 * {@inheritdoc}
	 */
	public function get_slug(): string {
		return 'block-styles';
	}

	/**
	 * {@inheritdoc}
	 */
	public function initialize(): void {
		add_action( 'init', array( $this, 'register_block_styles' ) );
		add_action( 'init', array( $this, 'enqueue_core_block_css' ) );
	}

	/**
	 * Block styles to register
	 *
	 * Filter with `stratawp_block_styles` to add, change or remove styles.
	 *
	 * @return array<int, array{blocks: string[], name: string, label: string, inline_style: string}>
	 */
	public function get_block_styles(): array {
		$boxes = array( 'core/group', 'core/columns', 'core/column', 'core/image' );

		$defaults = array(
			array(
				'blocks'       => array( 'core/columns' ),
				'name'         => 'columns-reverse',
				'label'        => __( 'Reverse on mobile', 'stratawp' ),
				'inline_style' => '@media only screen and (max-width: 782px) { .is-style-columns-reverse { flex-direction: column-reverse; } }',
			),
			array(
				'blocks'       => $boxes,
				'name'         => 'shadow-light',
				'label'        => __( 'Light shadow', 'stratawp' ),
				'inline_style' => '.is-style-shadow-light { box-shadow: var(--wp--preset--shadow--light); }',
			),
			array(
				'blocks'       => $boxes,
				'name'         => 'shadow-solid',
				'label'        => __( 'Solid shadow', 'stratawp' ),
				'inline_style' => '.is-style-shadow-solid { box-shadow: var(--wp--preset--shadow--solid); }',
			),
			array(
				'blocks'       => $boxes,
				'name'         => 'hidden-mobile',
				'label'        => __( 'Hidden on mobile', 'stratawp' ),
				'inline_style' => '@media only screen and (max-width: 600px) { .is-style-hidden-mobile { display: none !important; } }',
			),
		);

		return apply_filters( 'stratawp_block_styles', $defaults );
	}

	/**
	 * Register each block style once per block it applies to
	 */
	public function register_block_styles(): void {
		foreach ( $this->get_block_styles() as $style ) {
			foreach ( $style['blocks'] as $block ) {
				register_block_style(
					$block,
					array(
						'name'         => $style['name'],
						'label'        => $style['label'],
						'inline_style' => $style['inline_style'],
					)
				);
			}
		}
	}

	/**
	 * Enqueue every theme's per-block core CSS
	 *
	 * Loads `assets/css/blocks/core/<block>.css` from the parent theme, then
	 * from the child theme when one is active, for the matching `core/<block>`.
	 */
	public function enqueue_core_block_css(): void {
		$template = get_template_directory();
		$this->enqueue_from_root( $template, get_template_directory_uri(), 'stratawp-core-' );

		$stylesheet = get_stylesheet_directory();
		if ( $stylesheet !== $template ) {
			$this->enqueue_from_root( $stylesheet, get_stylesheet_directory_uri(), 'stratawp-child-core-' );
		}
	}

	/**
	 * Enqueue the core block CSS files of one theme, sorted by name
	 *
	 * @param string $root          Theme directory.
	 * @param string $uri           Theme directory URI.
	 * @param string $handle_prefix Prefix for each style handle.
	 */
	protected function enqueue_from_root( string $root, string $uri, string $handle_prefix ): void {
		$dir = $root . $this->core_css_dir;

		if ( ! is_dir( $dir ) ) {
			return;
		}

		$files = scandir( $dir );
		if ( false === $files ) {
			return;
		}
		sort( $files );

		foreach ( $files as $file ) {
			$path = $dir . '/' . $file;
			$name = substr( $file, 0, -4 );

			if ( '.css' !== substr( $file, -4 ) || '' === $name || ! is_file( $path ) ) {
				continue;
			}

			wp_enqueue_block_style(
				'core/' . $name,
				array(
					'handle' => $handle_prefix . $name,
					'src'    => $uri . $this->core_css_dir . '/' . $file,
					'path'   => $path,
					'ver'    => AssetVersion::of( $path ),
				)
			);
		}
	}
}
