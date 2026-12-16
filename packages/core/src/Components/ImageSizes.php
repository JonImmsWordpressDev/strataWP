<?php
/**
 * Image Sizes Component
 *
 * @package StrataWP
 */

namespace StrataWP\Components;

use StrataWP\ComponentInterface;

/**
 * Responsive image `sizes` tuning for better LCP/CLS, and the AVIF/WebP
 * siblings the build writes next to theme images in `dist/images`: the
 * `strata_picture()` template tag, and `<picture>` output for `core/image`
 * blocks that show a theme image.
 */
class ImageSizes implements ComponentInterface {

	/**
	 * {@inheritdoc}
	 */
	public function get_slug(): string {
		return 'image-sizes';
	}

	/**
	 * {@inheritdoc}
	 */
	public function initialize(): void {
		add_filter( 'wp_calculate_image_sizes', array( $this, 'filter_content_image_sizes_attr' ), 10, 2 );
		add_filter( 'wp_get_attachment_image_attributes', array( $this, 'filter_post_thumbnail_sizes_attr' ) );
		add_filter( 'render_block', array( $this, 'filter_image_block' ), 10, 2 );

		require_once dirname( __DIR__ ) . '/picture.php';
	}

	/**
	 * Raster extensions the build pipeline produces AVIF/WebP siblings for.
	 *
	 * @var string[]
	 */
	private const RASTER_EXTENSIONS = array( 'jpg', 'jpeg', 'png' );

	/**
	 * Sibling formats in preference order (best compression first).
	 *
	 * @var array<string, string>
	 */
	private const SIBLING_TYPES = array(
		'avif' => 'image/avif',
		'webp' => 'image/webp',
	);

	/**
	 * Attribute names the caller may not set (the helper owns them).
	 *
	 * @var string[]
	 */
	private const RESERVED_ATTRIBUTES = array( 'src', 'srcset', 'alt', 'type' );

	/**
	 * Find AVIF/WebP siblings of a theme image that exist on disk.
	 *
	 * @param string $relative_path Path relative to the theme directory (e.g. `dist/images/hero.jpg`).
	 * @return array<int, array{type: string, srcset: string}> Sources, AVIF first.
	 */
	public function get_picture_sources( string $relative_path ): array {
		$extension = strtolower( pathinfo( $relative_path, PATHINFO_EXTENSION ) );

		if ( ! $this->is_safe_path( $relative_path ) || ! in_array( $extension, self::RASTER_EXTENSIONS, true ) ) {
			return array();
		}

		$base    = substr( $relative_path, 0, -( strlen( $extension ) + 1 ) );
		$sources = array();

		foreach ( self::SIBLING_TYPES as $sibling_extension => $mime_type ) {
			$sibling = $base . '.' . $sibling_extension;

			if ( file_exists( get_theme_file_path( $sibling ) ) ) {
				$sources[] = array(
					'type'   => $mime_type,
					'srcset' => get_theme_file_uri( $sibling ),
				);
			}
		}

		return $sources;
	}

	/**
	 * Render a theme image as `<picture>` with AVIF/WebP sources when available.
	 *
	 * @param string               $relative_path Path relative to the theme directory.
	 * @param string               $alt           Alternative text.
	 * @param array<string,string> $attributes    Extra `<img>` attributes (names must be lowercase, no `on*` handlers).
	 * @return string Markup, or an empty string when the path is unsafe or the original is missing.
	 */
	public function render_picture( string $relative_path, string $alt, array $attributes = array() ): string {
		if ( ! $this->is_safe_path( $relative_path ) || ! file_exists( get_theme_file_path( $relative_path ) ) ) {
			return '';
		}

		$attribute_html = '';
		foreach ( $attributes as $name => $value ) {
			$name = (string) $name;

			if ( 1 !== preg_match( '/^[a-z][a-z0-9-]*$/', $name )
				|| 0 === strpos( $name, 'on' )
				|| in_array( $name, self::RESERVED_ATTRIBUTES, true )
			) {
				continue;
			}

			$attribute_html .= sprintf( ' %s="%s"', $name, esc_attr( (string) $value ) );
		}

		$sources = '';
		foreach ( $this->get_picture_sources( $relative_path ) as $source ) {
			$sources .= sprintf( '<source type="%s" srcset="%s">', esc_attr( $source['type'] ), esc_url( $source['srcset'] ) );
		}

		$image = sprintf(
			'<img src="%s" alt="%s"%s>',
			esc_url( get_theme_file_uri( $relative_path ) ),
			esc_attr( $alt ),
			$attribute_html
		);

		return '' === $sources ? $image : '<picture>' . $sources . $image . '</picture>';
	}

	/**
	 * Render a built theme image (under `dist/`) for the `strata_picture()`
	 * template tag.
	 *
	 * @param string               $path Path relative to the theme's `dist/` directory, e.g. `images/hero.jpg`.
	 * @param array<string, mixed> $args `alt`, plus any `<img>` attributes such as `sizes`, `class` or
	 *                                   `loading`. `width` and `height` are read from the file when
	 *                                   neither is given.
	 * @return string Markup, or an empty string when the path is unsafe or the built file is missing.
	 */
	public function picture_markup( string $path, array $args = array() ): string {
		$relative_path = 'dist/' . ltrim( $path, '/' );
		$alt           = isset( $args['alt'] ) && is_scalar( $args['alt'] ) ? (string) $args['alt'] : '';
		unset( $args['alt'] );

		if ( ! isset( $args['width'] ) && ! isset( $args['height'] ) && $this->is_safe_path( $relative_path ) ) {
			$file = get_theme_file_path( $relative_path );
			$size = file_exists( $file ) ? wp_getimagesize( $file ) : false;

			if ( is_array( $size ) && $size[0] > 0 && $size[1] > 0 ) {
				$args['width']  = $size[0];
				$args['height'] = $size[1];
			}
		}

		$attributes = array();
		foreach ( $args as $name => $value ) {
			if ( is_scalar( $value ) && ! is_bool( $value ) ) {
				$attributes[ (string) $name ] = (string) $value;
			}
		}

		return $this->render_picture( $relative_path, $alt, $attributes );
	}

	/**
	 * Wrap a `core/image` block's theme image in `<picture>` with its
	 * AVIF/WebP siblings.
	 *
	 * Only images whose `src` is in the theme's (or parent theme's)
	 * `dist/images/` and that have a sibling on disk are changed, on output
	 * only: the saved block markup stays as it is, so the editor never sees
	 * a difference.
	 *
	 * @param string               $block_content Rendered block markup.
	 * @param array<string, mixed> $block         Parsed block.
	 * @return string
	 */
	public function filter_image_block( string $block_content, array $block ): string {
		if ( 'core/image' !== ( $block['blockName'] ?? null ) || false !== stripos( $block_content, '<picture' ) ) {
			return $block_content;
		}

		if ( 1 !== preg_match( '/<img\b[^>]*>/i', $block_content, $image, PREG_OFFSET_CAPTURE )
			|| 1 !== preg_match( '/\ssrc\s*=\s*(["\'])(.*?)\1/is', $image[0][0], $src )
		) {
			return $block_content;
		}

		$relative_path = $this->theme_image_path( html_entity_decode( $src[2], ENT_QUOTES ) );
		$sources       = null === $relative_path ? array() : $this->get_picture_sources( $relative_path );

		if ( empty( $sources ) ) {
			return $block_content;
		}

		$picture = '<picture>';
		foreach ( $sources as $source ) {
			$picture .= sprintf( '<source type="%s" srcset="%s">', esc_attr( $source['type'] ), esc_url( $source['srcset'] ) );
		}
		$picture .= $image[0][0] . '</picture>';

		return substr_replace( $block_content, $picture, $image[0][1], strlen( $image[0][0] ) );
	}

	/**
	 * The theme-relative path of an image URL in the theme's `dist/images/`.
	 *
	 * @param string $url Image URL.
	 * @return string|null Path such as `dist/images/hero.jpg`, or null for any other URL.
	 */
	private function theme_image_path( string $url ): ?string {
		$url = (string) preg_replace( '/[?#].*$/s', '', $url );
		$url = (string) preg_replace( '#^https?:#i', '', $url );

		$bases = array_unique( array( get_stylesheet_directory_uri(), get_template_directory_uri() ) );
		foreach ( $bases as $base ) {
			$prefix = (string) preg_replace( '#^https?:#i', '', untrailingslashit( $base ) ) . '/dist/images/';

			if ( 0 === strpos( $url, $prefix ) && strlen( $url ) > strlen( $prefix ) ) {
				$relative_path = 'dist/images/' . rawurldecode( substr( $url, strlen( $prefix ) ) );

				return $this->is_safe_path( $relative_path ) ? $relative_path : null;
			}
		}

		return null;
	}

	/**
	 * Reject empty, absolute, NUL-containing, or traversing paths.
	 *
	 * @param string $path Candidate theme-relative path.
	 * @return bool
	 */
	private function is_safe_path( string $path ): bool {
		return '' !== $path
			&& false === strpos( $path, "\0" )
			&& 0 !== strpos( $path, '/' )
			&& 1 !== preg_match( '#(^|[\\\\/])\.\.([\\\\/]|$)#', $path );
	}

	/**
	 * Tune the `sizes` attribute for content images.
	 *
	 * @param string $sizes A source size value for a 'sizes' attribute.
	 * @param int[]  $size  Image size [ width, height ] in pixels.
	 * @return string
	 */
	public function filter_content_image_sizes_attr( string $sizes, array $size ): string {
		$width = $size[0] ?? 0;

		if ( 740 <= $width ) {
			$sizes = '100vw';
		}

		if ( is_active_sidebar( 'sidebar-1' ) ) {
			$sizes = '(min-width: 960px) 75vw, 100vw';
		}

		return $sizes;
	}

	/**
	 * Tune the `sizes` attribute for post thumbnails.
	 *
	 * @param array<string, string> $attr Attributes for the image markup.
	 * @return array<string, string>
	 */
	public function filter_post_thumbnail_sizes_attr( array $attr ): array {
		$attr['sizes'] = is_active_sidebar( 'sidebar-1' )
			? '(min-width: 960px) 75vw, 100vw'
			: '100vw';

		return $attr;
	}
}
