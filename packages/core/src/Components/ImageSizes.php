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
	 * When the build also wrote narrower copies (`hero-640w.avif`), each
	 * source's `srcset` lists them with `w` descriptors, then the full-size
	 * file at its own width.
	 *
	 * @param string $relative_path Path relative to the theme directory (e.g. `dist/images/hero.jpg`).
	 * @return array<int, array{type: string, srcset: string}> Sources, AVIF first.
	 */
	public function get_picture_sources( string $relative_path ): array {
		return $this->responsive_image( $relative_path )['sources'];
	}

	/**
	 * Sources, `<img>` `srcset` and intrinsic size of a theme image.
	 *
	 * @param string $relative_path Path relative to the theme directory.
	 * @return array{sources: array<int, array{type: string, srcset: string}>, srcset: string, width: int, height: int}
	 *         `srcset` is empty and the size is 0 unless the build wrote width variants.
	 */
	private function responsive_image( string $relative_path ): array {
		$result    = array(
			'sources' => array(),
			'srcset'  => '',
			'width'   => 0,
			'height'  => 0,
		);
		$extension = strtolower( pathinfo( $relative_path, PATHINFO_EXTENSION ) );

		if ( ! $this->is_safe_path( $relative_path ) || ! in_array( $extension, self::RASTER_EXTENSIONS, true ) ) {
			return $result;
		}

		$base     = substr( $relative_path, 0, -( strlen( $extension ) + 1 ) );
		$variants = $this->width_variants( $relative_path );

		if ( ! empty( $variants ) ) {
			$size = $this->image_size( $relative_path );
			if ( null === $size ) {
				$variants = array();
			} else {
				$result['width']  = $size[0];
				$result['height'] = $size[1];
			}
		}

		if ( ! empty( $variants ) ) {
			$result['srcset'] = $this->srcset( $relative_path, $variants, $extension, $result['width'] );
		}

		foreach ( self::SIBLING_TYPES as $sibling_extension => $mime_type ) {
			$sibling = $base . '.' . $sibling_extension;

			if ( file_exists( get_theme_file_path( $sibling ) ) ) {
				$result['sources'][] = array(
					'type'   => $mime_type,
					'srcset' => empty( $variants )
						? esc_url( get_theme_file_uri( $sibling ) )
						: $this->srcset( $sibling, $variants, $sibling_extension, $result['width'] ),
				);
			}
		}

		return $result;
	}

	/**
	 * Widths of the narrower copies the build wrote next to a theme image
	 * (`hero-320w.jpg`, `hero-640w.avif`, ...), whatever their format.
	 *
	 * @param string $relative_path Path relative to the theme directory.
	 * @return array<int, string> Width => variant path without its extension, narrowest first.
	 */
	private function width_variants( string $relative_path ): array {
		$directory = dirname( get_theme_file_path( $relative_path ) );
		$name      = pathinfo( $relative_path, PATHINFO_FILENAME );
		$prefix    = dirname( $relative_path );
		$files     = is_dir( $directory ) ? scandir( $directory ) : false;
		$variants  = array();

		foreach ( false === $files ? array() : $files as $file ) {
			if ( 1 === preg_match( '/^' . preg_quote( $name, '/' ) . '-([1-9][0-9]*)w\.[a-z]+$/i', $file, $match ) ) {
				$variants[ (int) $match[1] ] = ( '.' === $prefix ? '' : $prefix . '/' ) . $name . '-' . $match[1] . 'w';
			}
		}

		ksort( $variants );

		return $variants;
	}

	/**
	 * A `srcset` with `w` descriptors: each variant in `$extension` that
	 * exists and is narrower than the image, then the full-size file.
	 *
	 * @param string             $file      Full-size file, relative to the theme directory.
	 * @param array<int, string> $variants  Width => variant path without its extension.
	 * @param string             $extension Extension of the variants to list.
	 * @param int                $width     Width of the full-size file.
	 * @return string
	 */
	private function srcset( string $file, array $variants, string $extension, int $width ): string {
		$candidates = array();

		foreach ( $variants as $variant_width => $variant ) {
			$variant_file = $variant . '.' . $extension;

			if ( $variant_width < $width && file_exists( get_theme_file_path( $variant_file ) ) ) {
				$candidates[] = esc_url( get_theme_file_uri( $variant_file ) ) . ' ' . $variant_width . 'w';
			}
		}

		$candidates[] = esc_url( get_theme_file_uri( $file ) ) . ' ' . $width . 'w';

		return implode( ', ', $candidates );
	}

	/**
	 * Intrinsic size of a theme image.
	 *
	 * @param string $relative_path Path relative to the theme directory.
	 * @return array{0: int, 1: int}|null Width and height, or null when unreadable.
	 */
	private function image_size( string $relative_path ): ?array {
		$file = get_theme_file_path( $relative_path );
		$size = file_exists( $file ) ? wp_getimagesize( $file ) : false;

		return is_array( $size ) && $size[0] > 0 && $size[1] > 0 ? array( (int) $size[0], (int) $size[1] ) : null;
	}

	/**
	 * The default `sizes` for an image shown at most `$width` pixels wide.
	 *
	 * @param int $width Displayed (or intrinsic) width in pixels.
	 * @return string
	 */
	private function default_sizes( int $width ): string {
		return sprintf( '(max-width: %1$dpx) 100vw, %1$dpx', $width );
	}

	/**
	 * `<source>` tags for a responsive image.
	 *
	 * @param array<int, array{type: string, srcset: string}> $sources Sources.
	 * @param string                                          $sizes   `sizes` for sources with width descriptors, or ''.
	 * @return string
	 */
	private function source_tags( array $sources, string $sizes ): string {
		$html = '';
		foreach ( $sources as $source ) {
			$html .= sprintf(
				'<source type="%s" srcset="%s"%s>',
				esc_attr( $source['type'] ),
				esc_attr( $source['srcset'] ),
				'' === $sizes ? '' : sprintf( ' sizes="%s"', esc_attr( $sizes ) )
			);
		}

		return $html;
	}

	/**
	 * Render a theme image as `<picture>` with AVIF/WebP sources when available.
	 *
	 * When the build wrote width variants, the sources and the `<img>` get a
	 * `srcset` with `w` descriptors and a `sizes` (the given one, else one
	 * capped at the `width` attribute or the image's own width).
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

		$image = $this->responsive_image( $relative_path );
		$sizes = '';

		if ( '' !== $image['srcset'] ) {
			$display = isset( $attributes['width'] ) && ctype_digit( (string) $attributes['width'] ) && (int) $attributes['width'] > 0
				? (int) $attributes['width']
				: $image['width'];
			$sizes   = isset( $attributes['sizes'] ) && '' !== $attributes['sizes'] ? (string) $attributes['sizes'] : $this->default_sizes( $display );

			$attributes['sizes'] = $sizes;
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

		$sources = $this->source_tags( $image['sources'], $sizes );

		$img = sprintf(
			'<img src="%s"%s alt="%s"%s>',
			esc_url( get_theme_file_uri( $relative_path ) ),
			'' === $image['srcset'] ? '' : sprintf( ' srcset="%s"', esc_attr( $image['srcset'] ) ),
			esc_attr( $alt ),
			$attribute_html
		);

		return '' === $sources ? $img : '<picture>' . $sources . $img . '</picture>';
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
			$size = $this->image_size( $relative_path );

			if ( null !== $size ) {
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
	 * a difference. When the build wrote width variants, the sources get a
	 * `srcset` with `w` descriptors and the `<img>` gets the same for its own
	 * format, a `sizes` (capped at the block's fixed width, else the image's
	 * own width) unless it has one, and the image's `width` and `height`
	 * unless it has either.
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
		$responsive    = null === $relative_path ? null : $this->responsive_image( $relative_path );

		if ( null === $responsive || empty( $responsive['sources'] ) ) {
			return $block_content;
		}

		$img   = $image[0][0];
		$sizes = '';

		if ( '' !== $responsive['srcset'] ) {
			$sizes = $this->image_attribute( $img, 'sizes' );
			if ( null === $sizes || '' === $sizes ) {
				$sizes = $this->default_sizes( $this->block_display_width( $block, $img ) ?? $responsive['width'] );
				$extra = sprintf( ' sizes="%s"', esc_attr( $sizes ) );
			} else {
				$sizes = html_entity_decode( $sizes, ENT_QUOTES );
				$extra = '';
			}

			if ( null === $this->image_attribute( $img, 'srcset' ) ) {
				$extra = sprintf( ' srcset="%s"', esc_attr( $responsive['srcset'] ) ) . $extra;
			} else {
				$extra = '';
			}

			if ( null === $this->image_attribute( $img, 'width' ) && null === $this->image_attribute( $img, 'height' ) ) {
				$extra .= sprintf( ' width="%d" height="%d"', $responsive['width'], $responsive['height'] );
			}

			$img = (string) preg_replace_callback(
				'#\s*/?>$#',
				static function ( array $end ) use ( $extra ): string {
					return $extra . $end[0];
				},
				$img,
				1
			);
		}

		$picture = '<picture>' . $this->source_tags( $responsive['sources'], $sizes ) . $img . '</picture>';

		return substr_replace( $block_content, $picture, $image[0][1], strlen( $image[0][0] ) );
	}

	/**
	 * The value of an attribute in an `<img>` tag.
	 *
	 * @param string $img  The tag.
	 * @param string $name Attribute name.
	 * @return string|null The raw value, or null when the attribute is absent.
	 */
	private function image_attribute( string $img, string $name ): ?string {
		if ( 1 === preg_match( '/\s' . preg_quote( $name, '/' ) . '\s*=\s*(["\'])(.*?)\1/is', $img, $match ) ) {
			return $match[2];
		}

		return null;
	}

	/**
	 * The pixel width an image block is shown at, from its `width` attribute
	 * (`200` or `"200px"`) or the `<img>` `width`, when it is fixed.
	 *
	 * @param array<string, mixed> $block Parsed block.
	 * @param string               $img   The `<img>` tag.
	 * @return int|null
	 */
	private function block_display_width( array $block, string $img ): ?int {
		$candidates = array( $block['attrs']['width'] ?? null, $this->image_attribute( $img, 'width' ) );

		foreach ( $candidates as $width ) {
			if ( ( is_int( $width ) || is_float( $width ) ) && $width > 0 ) {
				return (int) round( $width );
			}
			if ( is_string( $width ) && 1 === preg_match( '/^\s*([0-9]+(?:\.[0-9]+)?)(?:px)?\s*$/', $width, $match ) && (float) $match[1] > 0 ) {
				return (int) round( (float) $match[1] );
			}
		}

		return null;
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
