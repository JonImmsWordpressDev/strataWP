<?php
/**
 * The `strata_picture()` template tag
 *
 * Loaded by the ImageSizes component when it initializes.
 *
 * @package StrataWP
 */

use StrataWP\Components\ImageSizes;

if ( ! function_exists( 'strata_get_picture' ) ) {
	/**
	 * A built theme image as `<picture>` with its AVIF and WebP siblings when
	 * the build wrote them, or as a plain `<img>` when it did not.
	 *
	 * @param string               $path Path relative to the theme's `dist/` directory, e.g. `images/hero.jpg`
	 *                                   for `src/images/hero.jpg`.
	 * @param array<string, mixed> $args `alt`, plus any `<img>` attributes such as `sizes`, `class` or
	 *                                   `loading`. `width` and `height` are read from the file when
	 *                                   neither is given.
	 * @return string Markup, or an empty string when the built file is missing.
	 */
	function strata_get_picture( string $path, array $args = array() ): string {
		return ( new ImageSizes() )->picture_markup( $path, $args );
	}
}

if ( ! function_exists( 'strata_picture' ) ) {
	/**
	 * Print a built theme image as `<picture>` with its AVIF and WebP siblings.
	 *
	 * @see strata_get_picture()
	 *
	 * @param string               $path Path relative to the theme's `dist/` directory, e.g. `images/hero.jpg`.
	 * @param array<string, mixed> $args `alt` and `<img>` attributes.
	 */
	function strata_picture( string $path, array $args = array() ): void {
		echo strata_get_picture( $path, $args ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- render_picture() escapes every attribute.
	}
}
