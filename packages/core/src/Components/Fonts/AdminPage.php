<?php
/**
 * Settings page for the Fonts component
 *
 * Settings > StrataWP Typography: the registered font settings, their
 * sanitizers, the page markup (views/admin-page.php) and its inline styles
 * and script (views/admin-page.css.php and views/admin-page.js.php).
 *
 * @package StrataWP
 */

namespace StrataWP\Components\Fonts;

use StrataWP\Components\Fonts;

/**
 * The StrataWP Typography settings page
 *
 * @phpstan-import-type FontPairing from GoogleFonts
 */
class AdminPage {

	/**
	 * Google Fonts service, for the font list.
	 *
	 * @var GoogleFonts
	 */
	private GoogleFonts $google;

	/**
	 * The component, for the current font loading mode.
	 *
	 * @var Fonts
	 */
	private Fonts $fonts;

	/**
	 * Curated Google Font pairings
	 *
	 * @var array<string, FontPairing>
	 */
	private array $font_pairings;

	/**
	 * Constructor
	 *
	 * @param Fonts       $fonts  The Fonts component.
	 * @param GoogleFonts $google Google Fonts service.
	 */
	public function __construct( Fonts $fonts, GoogleFonts $google ) {
		$this->fonts         = $fonts;
		$this->google        = $google;
		$this->font_pairings = $google->get_font_pairings();
	}

	/**
	 * Get available font weights
	 *
	 * @return array<int, string>
	 */
	public function get_available_weights(): array {
		return array(
			100 => 'Thin',
			200 => 'Extra Light',
			300 => 'Light',
			400 => 'Regular',
			500 => 'Medium',
			600 => 'Semi Bold',
			700 => 'Bold',
			800 => 'Extra Bold',
			900 => 'Black',
		);
	}

	/**
	 * Register admin menu page
	 */
	public function register_admin_menu(): void {
		add_options_page(
			__( 'StrataWP Typography', 'stratawp' ),
			__( 'StrataWP Typography', 'stratawp' ),
			'manage_options',
			'stratawp-typography',
			array( $this, 'render_admin_page' )
		);
	}

	/**
	 * Register settings
	 */
	public function register_settings(): void {
		// Font loading mode: 'google-api', 'self-hosted', or 'disabled'
		register_setting(
			'stratawp_typography',
			'stratawp_font_loading_mode',
			array(
				'type'              => 'string',
				'default'           => Fonts::MODE_DISABLED,
				'sanitize_callback' => array( $this, 'sanitize_font_loading_mode' ),
			)
		);

		// Font mode: 'pairing' or 'custom'
		register_setting(
			'stratawp_typography',
			'stratawp_font_mode',
			array(
				'type'              => 'string',
				'default'           => 'pairing',
				'sanitize_callback' => array( $this, 'sanitize_font_mode' ),
			)
		);

		// Recommended pairing selection
		register_setting(
			'stratawp_typography',
			'stratawp_font_pairing',
			array(
				'type'              => 'string',
				'default'           => 'playfair-source',
				'sanitize_callback' => array( $this, 'sanitize_font_pairing' ),
			)
		);

		// Custom heading font
		register_setting(
			'stratawp_typography',
			'stratawp_custom_heading_font',
			array(
				'type'              => 'string',
				'default'           => 'Montserrat',
				'sanitize_callback' => 'sanitize_text_field',
			)
		);

		// Custom heading font weights
		register_setting(
			'stratawp_typography',
			'stratawp_custom_heading_weights',
			array(
				'type'              => 'array',
				'default'           => array( 400, 600, 700 ),
				'sanitize_callback' => array( $this, 'sanitize_font_weights' ),
			)
		);

		// Custom body font
		register_setting(
			'stratawp_typography',
			'stratawp_custom_body_font',
			array(
				'type'              => 'string',
				'default'           => 'Open Sans',
				'sanitize_callback' => 'sanitize_text_field',
			)
		);

		// Custom body font weights
		register_setting(
			'stratawp_typography',
			'stratawp_custom_body_weights',
			array(
				'type'              => 'array',
				'default'           => array( 300, 400, 600 ),
				'sanitize_callback' => array( $this, 'sanitize_font_weights' ),
			)
		);

		// Base font size
		register_setting(
			'stratawp_typography',
			'stratawp_base_font_size',
			array(
				'type'              => 'integer',
				'default'           => 16,
				'sanitize_callback' => 'absint',
			)
		);

		// Line height
		register_setting(
			'stratawp_typography',
			'stratawp_line_height',
			array(
				'type'              => 'string',
				'default'           => '1.6',
				'sanitize_callback' => array( $this, 'sanitize_line_height' ),
			)
		);
	}

	/**
	 * Render admin page
	 */
	public function render_admin_page(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}

		$font_loading_mode      = $this->fonts->get_font_loading_mode();
		$font_mode              = get_option( 'stratawp_font_mode', 'pairing' );
		$current_pairing        = get_option( 'stratawp_font_pairing', 'playfair-source' );
		$custom_heading_font    = get_option( 'stratawp_custom_heading_font', 'Montserrat' );
		$custom_heading_weights = get_option( 'stratawp_custom_heading_weights', array( 400, 600, 700 ) );
		$custom_body_font       = get_option( 'stratawp_custom_body_font', 'Open Sans' );
		$custom_body_weights    = get_option( 'stratawp_custom_body_weights', array( 300, 400, 600 ) );
		$base_font_size         = get_option( 'stratawp_base_font_size', 16 );
		$line_height            = get_option( 'stratawp_line_height', '1.6' );

		$available_fonts   = $this->google->get_available_fonts();
		$available_weights = $this->get_available_weights();

		$font_pairings = $this->font_pairings;

		include __DIR__ . '/views/admin-page.php';
	}

	/**
	 * Enqueue admin styles
	 *
	 * @param string $hook Current admin page hook suffix.
	 */
	public function enqueue_admin_styles( $hook ): void {
		if ( 'settings_page_stratawp-typography' !== $hook ) {
			return;
		}

		// Enqueue Select2 for searchable dropdowns
		wp_enqueue_style(
			'select2',
			'https://cdn.jsdelivr.net/npm/select2@4.1.0-rc.0/dist/css/select2.min.css',
			array(),
			'4.1.0'
		);

		wp_enqueue_script(
			'select2',
			'https://cdn.jsdelivr.net/npm/select2@4.1.0-rc.0/dist/js/select2.min.js',
			array( 'jquery' ),
			'4.1.0',
			true
		);

		// Load fonts from pairings for preview
		$preview_fonts = array();
		foreach ( $this->font_pairings as $pairing ) {
			if ( ! isset( $pairing['heading']['system'] ) ) {
				$heading_family  = $pairing['heading']['family'];
				$heading_weights = implode( ';', $pairing['heading']['weights'] );
				$preview_fonts[] = "{$heading_family}:wght@{$heading_weights}";
			}
			if ( ! isset( $pairing['body']['system'] ) ) {
				$body_family     = $pairing['body']['family'];
				$body_weights    = implode( ';', $pairing['body']['weights'] );
				$preview_fonts[] = "{$body_family}:wght@{$body_weights}";
			}
		}

		// Load currently selected custom fonts for preview
		$custom_heading_font = get_option( 'stratawp_custom_heading_font', 'Montserrat' );
		$custom_body_font    = get_option( 'stratawp_custom_body_font', 'Open Sans' );
		$preview_fonts[]     = "{$custom_heading_font}:wght@400;600;700";
		$preview_fonts[]     = "{$custom_body_font}:wght@300;400;600";

		// Remove duplicates
		$preview_fonts = array_unique( $preview_fonts );

		if ( ! empty( $preview_fonts ) ) {
			$fonts_url = 'https://fonts.googleapis.com/css2?family=' .
						implode( '&family=', array_map( 'urlencode', $preview_fonts ) ) .
						'&display=swap';

			// phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- a ver query string would change the Google Fonts URL; the font list is already in it.
			wp_enqueue_style( 'stratawp-google-fonts-preview', $fonts_url, array(), null );
		}

		// Register empty style for inline styles
		// phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- source-less handle that only carries inline styles.
		// phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- source-less handle that only carries inline styles.
		wp_register_style( 'stratawp-typography-admin', false );
		wp_enqueue_style( 'stratawp-typography-admin' );
		wp_add_inline_style( 'stratawp-typography-admin', require __DIR__ . '/views/admin-page.css.php' );

		// Section toggles, Select2 and the font previews.
		// phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion -- source-less handle that only carries inline scripts.
		wp_register_script( 'stratawp-typography-admin', false, array( 'jquery', 'select2' ), null, true );
		wp_enqueue_script( 'stratawp-typography-admin' );
		wp_add_inline_script(
			'stratawp-typography-admin',
			'window.stratawpTypography = ' . wp_json_encode(
				array(
					'pairings'      => $this->font_pairings,
					'googleApiMode' => Fonts::MODE_GOOGLE_API,
				)
			) . ';',
			'before'
		);
		wp_add_inline_script( 'stratawp-typography-admin', require __DIR__ . '/views/admin-page.js.php' );
	}

	/**
	 * Sanitize font loading mode selection
	 *
	 * @param string $value Font loading mode
	 * @return string
	 */
	public function sanitize_font_loading_mode( string $value ): string {
		$valid_modes = array( Fonts::MODE_GOOGLE_API, Fonts::MODE_SELF_HOSTED, Fonts::MODE_DISABLED );
		return in_array( $value, $valid_modes, true ) ? $value : Fonts::MODE_DISABLED;
	}

	/**
	 * Sanitize font mode selection
	 *
	 * @param string $value Font mode
	 * @return string
	 */
	public function sanitize_font_mode( string $value ): string {
		return in_array( $value, array( 'pairing', 'custom' ) ) ? $value : 'pairing';
	}

	/**
	 * Sanitize font pairing selection
	 *
	 * @param string $value Selected pairing key
	 * @return string
	 */
	public function sanitize_font_pairing( string $value ): string {
		return array_key_exists( $value, $this->font_pairings ) ? $value : 'playfair-source';
	}

	/**
	 * Sanitize font weights array
	 *
	 * @param mixed $value Font weights array
	 * @return array<int>
	 */
	public function sanitize_font_weights( $value ): array {
		if ( ! is_array( $value ) ) {
			return array( 400 );
		}

		// Filter out empty strings (from hidden field) and validate
		$valid_weights = array( 100, 200, 300, 400, 500, 600, 700, 800, 900 );
		$weights       = array_filter(
			$value,
			function ( $weight ) use ( $valid_weights ) {
				return $weight !== '' && in_array( (int) $weight, $valid_weights );
			}
		);

		return ! empty( $weights ) ? array_map( 'intval', $weights ) : array( 400 );
	}

	/**
	 * Sanitize line height value
	 *
	 * @param string $value Line height value
	 * @return string
	 */
	public function sanitize_line_height( string $value ): string {
		$value = floatval( $value );
		return ( $value >= 1.2 && $value <= 2.0 ) ? strval( $value ) : '1.6';
	}
}
