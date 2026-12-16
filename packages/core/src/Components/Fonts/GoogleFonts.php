<?php
/**
 * Google Fonts service for the Fonts component
 *
 * The curated pairings, the Google Fonts catalog (from the Developer API,
 * with a curated fallback list) and the css2 font face lookup.
 *
 * @package StrataWP
 */

namespace StrataWP\Components\Fonts;

/**
 * Google Fonts data and requests
 *
 * @phpstan-type FontRole array{family: string, weights: list<int>, category: string}
 * @phpstan-type FontPairing array{name: string, description: string, heading: FontRole, body: FontRole}
 * @phpstan-type GoogleFont array{category: string, variants: list<string>, subsets: list<string>}
 */
class GoogleFonts {

	/**
	 * A current desktop Chrome user agent, so the css2 endpoint serves woff2.
	 */
	private const WOFF2_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

	/**
	 * Get curated Google Font pairings
	 *
	 * @return array<string, FontPairing>
	 */
	public function get_font_pairings(): array {
		return array(
			'playfair-source'         => array(
				'name'        => 'Classic Elegance',
				'description' => 'Playfair Display + Source Sans Pro',
				'heading'     => array(
					'family'   => 'Playfair Display',
					'weights'  => array( 400, 600, 700, 900 ),
					'category' => 'serif',
				),
				'body'        => array(
					'family'   => 'Source Sans Pro',
					'weights'  => array( 300, 400, 600, 700 ),
					'category' => 'sans-serif',
				),
			),
			'montserrat-merriweather' => array(
				'name'        => 'Modern Editorial',
				'description' => 'Montserrat + Merriweather',
				'heading'     => array(
					'family'   => 'Montserrat',
					'weights'  => array( 400, 600, 700, 800 ),
					'category' => 'sans-serif',
				),
				'body'        => array(
					'family'   => 'Merriweather',
					'weights'  => array( 300, 400, 700 ),
					'category' => 'serif',
				),
			),
			'raleway-lato'            => array(
				'name'        => 'Clean Professional',
				'description' => 'Raleway + Lato',
				'heading'     => array(
					'family'   => 'Raleway',
					'weights'  => array( 400, 600, 700, 800 ),
					'category' => 'sans-serif',
				),
				'body'        => array(
					'family'   => 'Lato',
					'weights'  => array( 300, 400, 700 ),
					'category' => 'sans-serif',
				),
			),
			'poppins-open'            => array(
				'name'        => 'Modern Friendly',
				'description' => 'Poppins + Open Sans',
				'heading'     => array(
					'family'   => 'Poppins',
					'weights'  => array( 400, 600, 700, 800 ),
					'category' => 'sans-serif',
				),
				'body'        => array(
					'family'   => 'Open Sans',
					'weights'  => array( 300, 400, 600, 700 ),
					'category' => 'sans-serif',
				),
			),
			'libre-roboto'            => array(
				'name'        => 'Bold & Clear',
				'description' => 'Libre Baskerville + Roboto',
				'heading'     => array(
					'family'   => 'Libre Baskerville',
					'weights'  => array( 400, 700 ),
					'category' => 'serif',
				),
				'body'        => array(
					'family'   => 'Roboto',
					'weights'  => array( 300, 400, 500, 700 ),
					'category' => 'sans-serif',
				),
			),
			'space-work'              => array(
				'name'        => 'Tech Modern',
				'description' => 'Space Grotesk + Work Sans',
				'heading'     => array(
					'family'   => 'Space Grotesk',
					'weights'  => array( 400, 500, 600, 700 ),
					'category' => 'sans-serif',
				),
				'body'        => array(
					'family'   => 'Work Sans',
					'weights'  => array( 300, 400, 500, 600 ),
					'category' => 'sans-serif',
				),
			),
			'cormorant-proza'         => array(
				'name'        => 'Refined Literary',
				'description' => 'Cormorant Garamond + Proza Libre',
				'heading'     => array(
					'family'   => 'Cormorant Garamond',
					'weights'  => array( 400, 600, 700 ),
					'category' => 'serif',
				),
				'body'        => array(
					'family'   => 'Proza Libre',
					'weights'  => array( 400, 500, 600 ),
					'category' => 'sans-serif',
				),
			),
			'inter-system'            => array(
				'name'        => 'System Default',
				'description' => 'Inter + System UI Stack',
				'heading'     => array(
					'family'   => 'Inter',
					'weights'  => array( 400, 600, 700, 800 ),
					'category' => 'sans-serif',
				),
				'body'        => array(
					'family'   => '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell',
					'weights'  => array(),
					'category' => 'sans-serif',
					'system'   => true,
				),
			),
		);
	}

	/**
	 * Fetch all Google Fonts from API
	 *
	 * @return array<string, GoogleFont>
	 */
	public function fetch_google_fonts_from_api(): array {
		// Check cache first (24 hour cache)
		$cached_fonts = get_transient( 'stratawp_google_fonts_list' );
		if ( false !== $cached_fonts && is_array( $cached_fonts ) ) {
			return $cached_fonts;
		}

		// Google Fonts API endpoint
		$api_key = apply_filters( 'stratawp_google_fonts_api_key', '' );

		// Fetch from API
		$api_url = 'https://www.googleapis.com/webfonts/v1/webfonts';
		if ( ! empty( $api_key ) ) {
			$api_url .= '?key=' . rawurlencode( (string) $api_key ) . '&sort=popularity';
		} else {
			$api_url .= '?sort=popularity';
		}

		$response = wp_remote_get(
			$api_url,
			array(
				'timeout'   => 10,
				'sslverify' => true,
			)
		);

		if ( is_wp_error( $response ) ) {
			// Fallback to curated list if API fails
			return $this->get_fallback_fonts();
		}

		$body = wp_remote_retrieve_body( $response );
		$data = json_decode( $body, true );

		if ( empty( $data['items'] ) ) {
			return $this->get_fallback_fonts();
		}

		$fonts = array();
		foreach ( $data['items'] as $font ) {
			$fonts[ $font['family'] ] = array(
				'category' => $font['category'] ?? 'sans-serif',
				'variants' => $font['variants'] ?? array( 'regular' ),
				'subsets'  => $font['subsets'] ?? array( 'latin' ),
			);
		}

		// Cache for 24 hours
		set_transient( 'stratawp_google_fonts_list', $fonts, DAY_IN_SECONDS );

		return $fonts;
	}

	/**
	 * Get list of available Google Fonts
	 *
	 * @return array<string, string>
	 */
	public function get_available_fonts(): array {
		$all_fonts = $this->fetch_google_fonts_from_api();

		// Convert to simple family => category format for backward compatibility
		$simple_fonts = array();
		foreach ( $all_fonts as $family => $data ) {
			$simple_fonts[ $family ] = $data['category'];
		}

		return $simple_fonts;
	}

	/**
	 * Get fallback font list (used when API is unavailable)
	 *
	 * @return array<string, GoogleFont>
	 */
	public function get_fallback_fonts(): array {
		return array(
			// Sans-serif fonts
			'Inter'             => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '600', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Roboto'            => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '500', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Open Sans'         => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '600', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Lato'              => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Montserrat'        => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '600', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Poppins'           => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '600', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Raleway'           => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '600', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Work Sans'         => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '600' ),
				'subsets'  => array( 'latin' ),
			),
			'Nunito'            => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'DM Sans'           => array(
				'category' => 'sans-serif',
				'variants' => array( 'regular', '700' ),
				'subsets'  => array( 'latin' ),
			),

			// Serif fonts
			'Playfair Display'  => array(
				'category' => 'serif',
				'variants' => array( 'regular', '600', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Merriweather'      => array(
				'category' => 'serif',
				'variants' => array( 'regular', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Libre Baskerville' => array(
				'category' => 'serif',
				'variants' => array( 'regular', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Lora'              => array(
				'category' => 'serif',
				'variants' => array( 'regular', '600', '700' ),
				'subsets'  => array( 'latin' ),
			),
			'Crimson Text'      => array(
				'category' => 'serif',
				'variants' => array( 'regular', '600', '700' ),
				'subsets'  => array( 'latin' ),
			),
		);
	}

	/**
	 * The generic category of a custom font, without a remote request: the
	 * cached Google list when there is one, else the curated fallback list.
	 *
	 * @param string $family Font family name.
	 * @return string
	 */
	public function get_font_category( string $family ): string {
		$cached = get_transient( 'stratawp_google_fonts_list' );
		$fonts  = is_array( $cached ) ? $cached : $this->get_fallback_fonts();

		return (string) ( $fonts[ $family ]['category'] ?? 'sans-serif' );
	}

	/**
	 * Read the `@font-face` blocks of a css2 response.
	 *
	 * @param string $css Stylesheet returned by the css2 endpoint.
	 * @return array<string, list<array{fontFamily: string, fontStyle: string, fontWeight: string, src: string[], unicodeRange?: string, fontDisplay: string}>> Faces keyed by family.
	 */
	public static function parse_font_faces( string $css ): array {
		$faces = array();
		if ( ! preg_match_all( '/@font-face\s*\{([^}]*)\}/i', $css, $blocks ) ) {
			return $faces;
		}

		foreach ( $blocks[1] as $block ) {
			$props = array();
			foreach ( explode( ';', $block ) as $declaration ) {
				$parts = explode( ':', $declaration, 2 );
				if ( 2 === count( $parts ) ) {
					$props[ strtolower( trim( $parts[0] ) ) ] = trim( $parts[1] );
				}
			}

			$family = trim( $props['font-family'] ?? '', " \t\n\r'\"" );
			preg_match_all( '/url\(\s*[\'"]?([^\'")\s]+)[\'"]?\s*\)/', $props['src'] ?? '', $urls );
			if ( '' === $family || empty( $urls[1] ) ) {
				continue;
			}

			$face = array(
				'fontFamily' => $family,
				'fontStyle'  => $props['font-style'] ?? 'normal',
				'fontWeight' => $props['font-weight'] ?? '400',
				'src'        => $urls[1],
			);
			if ( isset( $props['unicode-range'] ) ) {
				$face['unicodeRange'] = $props['unicode-range'];
			}
			$face['fontDisplay'] = $props['font-display'] ?? 'swap';

			$faces[ $family ][] = $face;
		}

		return $faces;
	}

	/**
	 * Fetch a css2 stylesheet and read its font faces.
	 *
	 * @param string $url Google Fonts css2 URL.
	 * @return array<string, list<array{fontFamily: string, fontStyle: string, fontWeight: string, src: string[], unicodeRange?: string, fontDisplay: string}>>|null Faces keyed by family, or null on any failure.
	 */
	public function fetch_font_faces( string $url ): ?array {
		$response = wp_remote_get(
			$url,
			array(
				'timeout'    => 10,
				'user-agent' => self::WOFF2_USER_AGENT,
			)
		);

		if ( is_wp_error( $response ) || 200 !== (int) wp_remote_retrieve_response_code( $response ) ) {
			return null;
		}

		$faces = self::parse_font_faces( wp_remote_retrieve_body( $response ) );

		return empty( $faces ) ? null : $faces;
	}
}
