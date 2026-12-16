<?php
/**
 * The theme.json data for the Fonts component
 *
 * Adds the `stratawp-heading` and `stratawp-body` font family presets (with
 * their font faces) to the theme's theme.json data, and points the body and
 * heading styles at them.
 *
 * @package StrataWP
 */

namespace StrataWP\Components\Fonts;

use StrataWP\Components\Fonts;

/**
 * The `wp_theme_json_data_theme` filter and the font faces it adds
 */
class ThemeJson {

	/**
	 * The component, for the saved font settings.
	 *
	 * @var Fonts
	 */
	private Fonts $fonts;

	/**
	 * Constructor
	 *
	 * @param Fonts $fonts The Fonts component.
	 */
	public function __construct( Fonts $fonts ) {
		$this->fonts = $fonts;
	}

	/**
	 * Font faces for a family from the theme's own font files, looked up in
	 * `assets/fonts` (the child theme first):
	 * - `<slug>.woff2`, a variable font spanning the weights;
	 * - `<slug>-<weight>.woff2` and `<slug>-<weight>-italic.woff2`.
	 *
	 * @param string $family  Font family name.
	 * @param int[]  $weights Weights to look for.
	 * @return array<int, array<string, mixed>> Empty when the theme ships no files.
	 */
	public function get_self_hosted_faces( string $family, array $weights ): array {
		$slug  = sanitize_title( $family );
		$faces = array();

		if ( $this->theme_font_file_exists( "{$slug}.woff2" ) ) {
			$range   = empty( $weights ) ? '100 900' : min( $weights ) . ' ' . max( $weights );
			$faces[] = $this->self_hosted_face( $family, 'normal', $range, "{$slug}.woff2" );
		}

		foreach ( $weights as $weight ) {
			foreach ( array(
				'normal' => '',
				'italic' => '-italic',
			) as $style => $suffix ) {
				$file = "{$slug}-{$weight}{$suffix}.woff2";
				if ( $this->theme_font_file_exists( $file ) ) {
					$faces[] = $this->self_hosted_face( $family, $style, (string) $weight, $file );
				}
			}
		}

		/**
		 * Filters the font faces a font family carries in theme.json.
		 *
		 * @param array  $faces  Font faces, in theme.json `fontFace` shape.
		 * @param string $family Font family name.
		 * @param string $mode   Font loading mode.
		 */
		return apply_filters( 'stratawp_font_faces', $faces, $family, $this->fonts->get_font_loading_mode() );
	}

	/**
	 * Whether a font file exists in the child or the parent theme.
	 *
	 * @param string $file File name in assets/fonts.
	 * @return bool
	 */
	private function theme_font_file_exists( string $file ): bool {
		return file_exists( get_theme_file_path( "assets/fonts/{$file}" ) );
	}

	/**
	 * One theme.json font face for a theme font file.
	 *
	 * @param string $family Font family name.
	 * @param string $style  Font style.
	 * @param string $weight Font weight or weight range.
	 * @param string $file   File name in assets/fonts.
	 * @return array<string, mixed>
	 */
	private function self_hosted_face( string $family, string $style, string $weight, string $file ): array {
		return array(
			'fontFamily'  => $family,
			'fontStyle'   => $style,
			'fontWeight'  => $weight,
			'src'         => array( "file:./assets/fonts/{$file}" ),
			'fontDisplay' => 'swap',
		);
	}

	/**
	 * The font faces a selected font carries in theme.json.
	 *
	 * @param array{family: string, category: string, weights: int[], system: bool} $font     FontSpec.
	 * @param string                                                                $mode     Font loading mode.
	 * @param array<string, array<int, array<string, mixed>>>|null                  $resolved Resolved Google faces, keyed by family.
	 * @return array<int, array<string, mixed>>
	 */
	private function get_font_faces( array $font, string $mode, ?array $resolved ): array {
		if ( $font['system'] ) {
			return array();
		}

		if ( Fonts::MODE_SELF_HOSTED === $mode ) {
			return $this->get_self_hosted_faces( $font['family'], $font['weights'] );
		}

		$faces = array_values( $resolved[ $font['family'] ] ?? array() );

		/** This filter is documented in ThemeJson::get_self_hosted_faces(). */
		return apply_filters( 'stratawp_font_faces', $faces, $font['family'], $mode );
	}

	/**
	 * One `stratawp-*` font family preset.
	 *
	 * @param string                                                                $slug  Preset slug.
	 * @param string                                                                $name  Preset name.
	 * @param array{family: string, category: string, weights: int[], system: bool} $font  FontSpec.
	 * @param array<int, array<string, mixed>>                                      $faces Font faces.
	 * @return array<string, mixed>
	 */
	private function font_family_preset( string $slug, string $name, array $font, array $faces ): array {
		$family = str_replace( array( '"', "'" ), '', $font['family'] );

		$preset = array(
			'slug'       => $slug,
			'name'       => $name,
			'fontFamily' => $font['system'] ? $font['family'] : "'{$family}', {$font['category']}",
		);
		if ( ! empty( $faces ) ) {
			$preset['fontFace'] = $faces;
		}
		return $preset;
	}

	/**
	 * The theme's own font families and custom CSS, as the merged theme data
	 * will have them.
	 *
	 * The filtered data keys presets by origin (`['theme' => [...]]`), so the
	 * theme's list is read from the `theme` key, with a flat list accepted
	 * too. In a child theme the filter sees only the child's theme.json, and
	 * WordPress merges the parent's under it afterwards: a theme-origin
	 * family list or `styles.css` in the update replaces the parent's. So
	 * when the child does not set them, the parent's are used.
	 *
	 * @param array<string, mixed> $theme Theme data from get_data().
	 * @return array{fontFamilies: array<int, mixed>, css: string}
	 */
	private function get_base_theme_data( array $theme ): array {
		$families = self::theme_font_families( $theme );
		$css      = isset( $theme['styles']['css'] ) ? (string) $theme['styles']['css'] : null;

		if ( ( null === $families || null === $css ) && get_template_directory() !== get_stylesheet_directory() ) {
			$parent = wp_json_file_decode( get_template_directory() . '/theme.json', array( 'associative' => true ) );
			if ( is_array( $parent ) ) {
				$families = $families ?? self::theme_font_families( $parent );
				$css      = $css ?? ( isset( $parent['styles']['css'] ) ? (string) $parent['styles']['css'] : null );
			}
		}

		return array(
			'fontFamilies' => $families ?? array(),
			'css'          => $css ?? '',
		);
	}

	/**
	 * The theme-origin font families in theme data, or null when it sets none.
	 *
	 * @param array<string, mixed> $theme Theme data, keyed by origin or as in a theme.json file.
	 * @return array<int, mixed>|null
	 */
	private static function theme_font_families( array $theme ): ?array {
		$families = $theme['settings']['typography']['fontFamilies'] ?? null;
		if ( ! is_array( $families ) ) {
			return null;
		}
		if ( array_is_list( $families ) ) {
			return $families;
		}
		return isset( $families['theme'] ) && is_array( $families['theme'] ) ? array_values( $families['theme'] ) : null;
	}

	/**
	 * Add the selected fonts to the theme's theme.json data.
	 *
	 * The theme's own font families are kept (minus any `stratawp-*` ones),
	 * `stratawp-heading` and `stratawp-body` are added, and the body and
	 * heading styles point at them. Saved base size and line height apply to
	 * the body. `--font-heading` and `--font-body` are appended to the theme's
	 * custom CSS for SCSS that reads them.
	 *
	 * Not type-hinted: a plugin can apply this filter with its own data class
	 * that is not a WP_Theme_JSON_Data subclass (WordPress keeps a
	 * back-compat branch for that), so any object with `get_data()` and
	 * `update_with()` is accepted and anything else is returned untouched.
	 *
	 * @param \WP_Theme_JSON_Data|mixed $data Theme data.
	 * @return \WP_Theme_JSON_Data|mixed
	 */
	public function filter( $data ) {
		if ( ! is_object( $data ) || ! method_exists( $data, 'get_data' ) || ! method_exists( $data, 'update_with' ) ) {
			return $data;
		}

		$base  = $this->get_base_theme_data( (array) $data->get_data() );
		$mode  = $this->fonts->get_font_loading_mode();
		$fonts = $this->fonts->get_selected_fonts();

		$heading = $fonts['heading'];
		$body    = $fonts['body'];

		$resolved = Fonts::MODE_GOOGLE_API === $mode ? $this->fonts->get_resolved_google_faces() : null;

		// One family in both roles declares its faces once, with every weight.
		$same_family = ! $heading['system'] && $heading['family'] === $body['family'];
		if ( $same_family ) {
			$heading['weights'] = array_values( array_unique( array_merge( $heading['weights'], $body['weights'] ) ) );
			sort( $heading['weights'] );
		}

		$families = array_values(
			array_filter(
				$base['fontFamilies'],
				static fn ( $family ): bool => ! ( is_array( $family ) && str_starts_with( (string) ( $family['slug'] ?? '' ), 'stratawp-' ) )
			)
		);

		$families[] = $this->font_family_preset( 'stratawp-heading', 'Heading', $heading, $this->get_font_faces( $heading, $mode, $resolved ) );
		$families[] = $this->font_family_preset( 'stratawp-body', 'Body', $body, $same_family ? array() : $this->get_font_faces( $body, $mode, $resolved ) );

		$typography = array( 'fontFamily' => 'var:preset|font-family|stratawp-body' );

		// Only saved values apply. The explicit `false` default matters: without
		// it, admin requests (the editor) get the registered setting default,
		// and the canvas would differ from the front end.
		$base_font_size = get_option( 'stratawp_base_font_size', false );
		if ( false !== $base_font_size ) {
			$typography['fontSize'] = (int) $base_font_size . 'px';
		}
		$line_height = get_option( 'stratawp_line_height', false );
		if ( false !== $line_height ) {
			$typography['lineHeight'] = (string) $line_height;
		}

		$css = $base['css'];

		return $data->update_with(
			array(
				'version'  => 3,
				'settings' => array(
					'typography' => array( 'fontFamilies' => $families ),
				),
				'styles'   => array(
					'typography' => $typography,
					'elements'   => array(
						'heading' => array(
							'typography' => array( 'fontFamily' => 'var:preset|font-family|stratawp-heading' ),
						),
					),
					'css'        => $css . ':root{--font-heading:var(--wp--preset--font-family--stratawp-heading);--font-body:var(--wp--preset--font-family--stratawp-body);}',
				),
			)
		);
	}
}
