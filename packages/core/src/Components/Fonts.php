<?php
/**
 * Font Component
 *
 * Delivers the chosen font pairing (or custom fonts) through theme.json, so
 * the block editor canvas and the front end use the same fonts. The theme
 * data gains two presets, `stratawp-heading` and `stratawp-body`, that the
 * body and heading styles point at, plus `--font-heading` / `--font-body`
 * compatibility variables for SCSS that reads them.
 *
 * Font Loading Modes:
 * - 'google-api': The presets carry the Google font faces resolved when the
 *                 settings are saved (gstatic URLs in `fontFace`). Until they
 *                 resolve, the Google stylesheet is enqueued on
 *                 `enqueue_block_assets`, which covers the front end and the
 *                 editor canvas.
 * - 'self-hosted': No remote requests. The presets carry `fontFace` entries
 *                  for the font files the theme ships in `assets/fonts` (the
 *                  child theme first), or just the family name when there are
 *                  none (bring the faces yourself, for example from an
 *                  npm font package).
 * - 'disabled': Component outputs nothing (fully manual font management)
 *
 * Until a mode is explicitly saved, the component behaves as 'disabled' on
 * the frontend: no Google Fonts request and no theme.json changes, so a
 * theme's own fonts (e.g. theme.json fontFace) are never overridden by
 * defaults. The settings page is always registered so the feature can be
 * enabled from the admin.
 *
 * The work is split across Fonts\GoogleFonts (pairings, the Google font
 * list and face lookups), Fonts\AdminPage (the settings page) and
 * Fonts\ThemeJson (the theme.json filter); this class keeps the public API.
 *
 * @package StrataWP
 */

namespace StrataWP\Components;

use StrataWP\ComponentInterface;
use StrataWP\Components\Fonts\AdminPage;
use StrataWP\Components\Fonts\GoogleFonts;
use StrataWP\Components\Fonts\ThemeJson;

/**
 * Font Management Component
 *
 * @phpstan-import-type FontPairing from GoogleFonts
 */
class Fonts implements ComponentInterface {

	/**
	 * Curated Google Font pairings
	 *
	 * @var array<string, FontPairing>
	 */
	private array $font_pairings = array();

	/**
	 * Font loading mode constants
	 */
	public const MODE_GOOGLE_API  = 'google-api';
	public const MODE_SELF_HOSTED = 'self-hosted';
	public const MODE_DISABLED    = 'disabled';

	/**
	 * Option holding the Google font faces resolved for one css2 URL.
	 */
	public const GOOGLE_FACES_OPTION = 'stratawp_google_font_faces';

	/**
	 * Settings whose change can change the Google fonts URL.
	 */
	private const FONT_OPTIONS = array(
		'stratawp_font_loading_mode',
		'stratawp_font_mode',
		'stratawp_font_pairing',
		'stratawp_custom_heading_font',
		'stratawp_custom_heading_weights',
		'stratawp_custom_body_font',
		'stratawp_custom_body_weights',
	);

	/**
	 * Whether resolve_google_font_faces() is already queued for this request.
	 *
	 * @var bool
	 */
	private bool $resolution_queued = false;

	/**
	 * Google Fonts service.
	 *
	 * @var GoogleFonts
	 */
	private GoogleFonts $google;

	/**
	 * Settings page.
	 *
	 * @var AdminPage|null
	 */
	private ?AdminPage $admin = null;

	/**
	 * The theme.json filter.
	 *
	 * @var ThemeJson|null
	 */
	private ?ThemeJson $theme_json = null;

	/**
	 * Load the curated pairings, which every font lookup reads.
	 */
	public function __construct() {
		$this->google        = new GoogleFonts();
		$this->font_pairings = $this->google->get_font_pairings();
	}

	/**
	 * The settings page, created on first use.
	 *
	 * @return AdminPage
	 */
	private function admin(): AdminPage {
		$this->admin ??= new AdminPage( $this, $this->google );
		return $this->admin;
	}

	/**
	 * The theme.json filter, created on first use.
	 *
	 * @return ThemeJson
	 */
	private function theme_json(): ThemeJson {
		$this->theme_json ??= new ThemeJson( $this );
		return $this->theme_json;
	}

	/**
	 * Get component slug
	 *
	 * @return string
	 */
	public function get_slug(): string {
		return 'fonts';
	}

	/**
	 * Get current font loading mode
	 *
	 * @return string
	 */
	public function get_font_loading_mode(): string {
		$saved = get_option( 'stratawp_font_loading_mode', '' );

		// Never-saved (or invalid) settings behave as disabled: a fresh site
		// must not call Google or override theme fonts until typography is
		// explicitly configured.
		$valid = array( self::MODE_GOOGLE_API, self::MODE_SELF_HOSTED, self::MODE_DISABLED );
		$mode  = in_array( $saved, $valid, true ) ? $saved : self::MODE_DISABLED;

		// Allow filter override for programmatic control
		return apply_filters( 'stratawp_font_loading_mode', $mode );
	}

	/**
	 * Check if self-hosted mode is enabled
	 *
	 * @return bool
	 */
	public function is_self_hosted(): bool {
		return $this->get_font_loading_mode() === self::MODE_SELF_HOSTED;
	}

	/**
	 * Check if component is disabled
	 *
	 * @return bool
	 */
	public function is_disabled(): bool {
		return $this->get_font_loading_mode() === self::MODE_DISABLED;
	}

	/**
	 * Initialize the component
	 */
	public function initialize(): void {
		// The settings UI is always available, even while disabled —
		// otherwise the feature could never be enabled from the admin.
		add_action( 'admin_menu', array( $this, 'register_admin_menu' ) );
		add_action( 'admin_init', array( $this, 'register_settings' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'enqueue_admin_styles' ) );

		// Saving any font setting re-resolves the Google font faces.
		foreach ( self::FONT_OPTIONS as $option ) {
			add_action( "add_option_{$option}", array( $this, 'queue_google_font_resolution' ) );
			add_action( "update_option_{$option}", array( $this, 'queue_google_font_resolution' ) );
		}

		// No frontend output unless a mode was explicitly enabled.
		if ( $this->is_disabled() ) {
			return;
		}

		add_filter( 'wp_theme_json_data_theme', array( $this, 'filter_theme_json' ) );

		// The Google stylesheet is the fallback until the faces for the
		// current URL are resolved into theme.json.
		if ( self::MODE_GOOGLE_API === $this->get_font_loading_mode()
			&& null !== $this->get_google_fonts_url()
			&& null === $this->get_resolved_google_faces() ) {
			add_action( 'enqueue_block_assets', array( $this, 'enqueue_google_fonts' ) );
		}
	}


	/**
	 * Register admin menu page
	 */
	public function register_admin_menu(): void {
		$this->admin()->register_admin_menu();
	}

	/**
	 * Register settings
	 */
	public function register_settings(): void {
		$this->admin()->register_settings();
	}

	/**
	 * Render admin page
	 */
	public function render_admin_page(): void {
		$this->admin()->render_admin_page();
	}

	/**
	 * Enqueue admin styles and scripts
	 *
	 * @param string $hook Current admin page hook suffix.
	 */
	public function enqueue_admin_styles( $hook ): void {
		$this->admin()->enqueue_admin_styles( $hook );
	}

	/**
	 * Sanitize font loading mode selection
	 *
	 * @param string $value Font loading mode
	 * @return string
	 */
	public function sanitize_font_loading_mode( string $value ): string {
		return $this->admin()->sanitize_font_loading_mode( $value );
	}

	/**
	 * Sanitize font mode selection
	 *
	 * @param string $value Font mode
	 * @return string
	 */
	public function sanitize_font_mode( string $value ): string {
		return $this->admin()->sanitize_font_mode( $value );
	}

	/**
	 * Sanitize font pairing selection
	 *
	 * @param string $value Selected pairing key
	 * @return string
	 */
	public function sanitize_font_pairing( string $value ): string {
		return $this->admin()->sanitize_font_pairing( $value );
	}

	/**
	 * Sanitize font weights array
	 *
	 * @param mixed $value Font weights array
	 * @return array<int>
	 */
	public function sanitize_font_weights( $value ): array {
		return $this->admin()->sanitize_font_weights( $value );
	}

	/**
	 * Sanitize line height value
	 *
	 * @param string $value Line height value
	 * @return string
	 */
	public function sanitize_line_height( string $value ): string {
		return $this->admin()->sanitize_line_height( $value );
	}

	/**
	 * The heading and body fonts, from the pairing or the custom options.
	 *
	 * @return array{heading: array{family: string, category: string, weights: int[], system: bool}, body: array{family: string, category: string, weights: int[], system: bool}}
	 */
	public function get_selected_fonts(): array {
		if ( 'custom' === get_option( 'stratawp_font_mode', 'pairing' ) ) {
			$heading_family = (string) get_option( 'stratawp_custom_heading_font', 'Montserrat' );
			$body_family    = (string) get_option( 'stratawp_custom_body_font', 'Open Sans' );

			return array(
				'heading' => $this->font_spec(
					$heading_family,
					$this->get_font_category( $heading_family ),
					get_option( 'stratawp_custom_heading_weights', array( 400, 600, 700 ) ),
					false
				),
				'body'    => $this->font_spec(
					$body_family,
					$this->get_font_category( $body_family ),
					get_option( 'stratawp_custom_body_weights', array( 300, 400, 600 ) ),
					false
				),
			);
		}

		$pairing_key = get_option( 'stratawp_font_pairing', 'playfair-source' );
		$pairing     = $this->font_pairings[ $pairing_key ] ?? $this->font_pairings['playfair-source'];

		$fonts = array();
		foreach ( array( 'heading', 'body' ) as $role ) {
			$fonts[ $role ] = $this->font_spec(
				$pairing[ $role ]['family'],
				$pairing[ $role ]['category'],
				$pairing[ $role ]['weights'],
				! empty( $pairing[ $role ]['system'] )
			);
		}
		return $fonts;
	}

	/**
	 * Normalise one font into a FontSpec.
	 *
	 * @param string $family   Font family name or system stack.
	 * @param string $category Generic family, such as serif.
	 * @param mixed  $weights  Weights, as stored.
	 * @param bool   $system   Whether the family is a system font stack.
	 * @return array{family: string, category: string, weights: int[], system: bool}
	 */
	private function font_spec( string $family, string $category, $weights, bool $system ): array {
		$weights = array_values(
			array_filter(
				array_map( 'intval', is_array( $weights ) ? $weights : array() ),
				static fn ( int $weight ): bool => $weight > 0
			)
		);

		return array(
			'family'   => $family,
			'category' => $category,
			'weights'  => $weights,
			'system'   => $system,
		);
	}


	/**
	 * The generic category of a custom font, without a remote request.
	 *
	 * @param string $family Font family name.
	 * @return string
	 */
	private function get_font_category( string $family ): string {
		return $this->google->get_font_category( $family );
	}

	/**
	 * The Google Fonts css2 URL for the selected fonts.
	 *
	 * @return string|null Null when both fonts are system fonts.
	 */
	public function get_google_fonts_url(): ?string {
		$fonts     = $this->get_selected_fonts();
		$available = 'custom' === get_option( 'stratawp_font_mode', 'pairing' ) ? $this->google->get_available_fonts() : null;

		// Family => weights; one family used twice loads its weights once.
		$families = array();
		foreach ( $fonts as $font ) {
			if ( $font['system'] || ( null !== $available && ! isset( $available[ $font['family'] ] ) ) ) {
				continue;
			}
			$families[ $font['family'] ] = array_merge( $families[ $font['family'] ] ?? array(), $font['weights'] );
		}

		if ( empty( $families ) ) {
			return null;
		}

		$fonts_to_load = array();
		foreach ( $families as $family => $weights ) {
			$weights = array_unique( $weights );
			sort( $weights );
			$fonts_to_load[] = empty( $weights ) ? $family : "{$family}:wght@" . implode( ';', $weights );
		}

		return 'https://fonts.googleapis.com/css2?family=' .
			implode( '&family=', array_map( 'urlencode', $fonts_to_load ) ) .
			'&display=swap';
	}

	/**
	 * Enqueue the Google Fonts stylesheet.
	 *
	 * Runs on `enqueue_block_assets` (front end and editor canvas) while the
	 * faces for the current URL are not resolved into theme.json.
	 */
	public function enqueue_google_fonts(): void {
		$fonts_url = $this->get_google_fonts_url();

		if ( null !== $fonts_url ) {
			wp_enqueue_style(
				'stratawp-google-fonts',
				$fonts_url,
				array(),
				null // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- a ver query string would change the Google Fonts URL; the font list is already in it.
			);
		}
	}


	/**
	 * Read the `@font-face` blocks of a css2 response.
	 *
	 * @param string $css Stylesheet returned by the css2 endpoint.
	 * @return array<string, list<array{fontFamily: string, fontStyle: string, fontWeight: string, src: string[], unicodeRange?: string, fontDisplay: string}>> Faces keyed by family.
	 */
	public static function parse_font_faces( string $css ): array {
		return GoogleFonts::parse_font_faces( $css );
	}

	/**
	 * Resolve the Google font faces once, at the end of the request that
	 * saved a font setting (when every setting has its new value).
	 */
	public function queue_google_font_resolution(): void {
		if ( $this->resolution_queued ) {
			return;
		}
		$this->resolution_queued = true;
		add_action( 'shutdown', array( $this, 'resolve_google_font_faces' ) );
	}

	/**
	 * Fetch the css2 stylesheet for the current URL and store its faces, so
	 * theme.json can carry the gstatic font URLs. Any failure stores nothing
	 * and leaves the stylesheet fallback in place.
	 */
	public function resolve_google_font_faces(): void {
		if ( self::MODE_GOOGLE_API !== $this->get_font_loading_mode() ) {
			return;
		}

		$url = $this->get_google_fonts_url();
		if ( null === $url ) {
			return;
		}

		$faces = $this->google->fetch_font_faces( $url );
		if ( null === $faces ) {
			return;
		}

		update_option(
			self::GOOGLE_FACES_OPTION,
			array(
				'url'   => $url,
				'faces' => $faces,
			),
			false
		);
	}

	/**
	 * The stored Google faces, when they were resolved for the current URL.
	 *
	 * @return array<string, array<int, array<string, mixed>>>|null Faces keyed by family, or null.
	 */
	public function get_resolved_google_faces(): ?array {
		$stored = get_option( self::GOOGLE_FACES_OPTION, array() );
		$url    = $this->get_google_fonts_url();

		if ( null === $url || ! is_array( $stored ) || ( $stored['url'] ?? null ) !== $url || ! is_array( $stored['faces'] ?? null ) ) {
			return null;
		}

		return $stored['faces'];
	}

	/**
	 * Font faces for a family from the theme's own font files, looked up in
	 * `assets/fonts` (the child theme first).
	 *
	 * @param string $family  Font family name.
	 * @param int[]  $weights Weights to look for.
	 * @return array<int, array<string, mixed>> Empty when the theme ships no files.
	 */
	public function get_self_hosted_faces( string $family, array $weights ): array {
		return $this->theme_json()->get_self_hosted_faces( $family, $weights );
	}

	/**
	 * Add the selected fonts to the theme's theme.json data.
	 *
	 * @param \WP_Theme_JSON_Data|mixed $data Theme data.
	 * @return \WP_Theme_JSON_Data|mixed
	 */
	public function filter_theme_json( $data ) {
		return $this->theme_json()->filter( $data );
	}

	/**
	 * Get current font pairing
	 *
	 * @return FontPairing|null
	 */
	public function get_current_pairing(): ?array {
		$pairing_key = get_option( 'stratawp_font_pairing', 'playfair-source' );
		return $this->font_pairings[ $pairing_key ] ?? null;
	}
}
