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
 * @package StrataWP
 */

namespace StrataWP\Components;

use StrataWP\ComponentInterface;

/**
 * Font Management Component
 *
 * @phpstan-type FontRole array{family: string, weights: list<int>, category: string}
 * @phpstan-type FontPairing array{name: string, description: string, heading: FontRole, body: FontRole}
 * @phpstan-type GoogleFont array{category: string, variants: list<string>, subsets: list<string>}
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
	 * A current desktop Chrome user agent, so the css2 endpoint serves woff2.
	 */
	private const WOFF2_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

	/**
	 * Whether resolve_google_font_faces() is already queued for this request.
	 *
	 * @var bool
	 */
	private bool $resolution_queued = false;

	/**
	 * Load the curated pairings, which every font lookup reads.
	 */
	public function __construct() {
		$this->font_pairings = $this->get_font_pairings();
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
	 * Get curated Google Font pairings
	 *
	 * @return array<string, FontPairing>
	 */
	private function get_font_pairings(): array {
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
	private function fetch_google_fonts_from_api(): array {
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
			$api_url .= '?key=' . $api_key . '&sort=popularity';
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
	private function get_available_fonts(): array {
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
	private function get_fallback_fonts(): array {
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
	 * Get available font weights
	 *
	 * @return array<int, string>
	 */
	private function get_available_weights(): array {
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
				'default'           => self::MODE_DISABLED,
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

		$font_loading_mode      = $this->get_font_loading_mode();
		$font_mode              = get_option( 'stratawp_font_mode', 'pairing' );
		$current_pairing        = get_option( 'stratawp_font_pairing', 'playfair-source' );
		$custom_heading_font    = get_option( 'stratawp_custom_heading_font', 'Montserrat' );
		$custom_heading_weights = get_option( 'stratawp_custom_heading_weights', array( 400, 600, 700 ) );
		$custom_body_font       = get_option( 'stratawp_custom_body_font', 'Open Sans' );
		$custom_body_weights    = get_option( 'stratawp_custom_body_weights', array( 300, 400, 600 ) );
		$base_font_size         = get_option( 'stratawp_base_font_size', 16 );
		$line_height            = get_option( 'stratawp_line_height', '1.6' );

		$available_fonts   = $this->get_available_fonts();
		$available_weights = $this->get_available_weights();

		?>
		<div class="wrap">
			<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
			<p class="description"><?php esc_html_e( 'Configure typography settings for your theme.', 'stratawp' ); ?></p>

			<form method="post" action="options.php">
				<?php
				settings_fields( 'stratawp_typography' );
				do_settings_sections( 'stratawp_typography' );
				?>

				<!-- Font Loading Mode -->
				<h2><?php esc_html_e( 'Font Loading', 'stratawp' ); ?></h2>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row">
							<?php esc_html_e( 'Font Loading Mode', 'stratawp' ); ?>
						</th>
						<td>
							<fieldset>
								<label>
									<input type="radio" name="stratawp_font_loading_mode" value="<?php echo esc_attr( self::MODE_GOOGLE_API ); ?>" <?php checked( $font_loading_mode, self::MODE_GOOGLE_API ); ?>>
									<strong><?php esc_html_e( 'Google Fonts API', 'stratawp' ); ?></strong>
									<span class="description" style="display: block; margin-left: 25px;">
										<?php esc_html_e( 'Load fonts from Google Fonts API (easy setup, external requests)', 'stratawp' ); ?>
									</span>
								</label>
								<br><br>
								<label>
									<input type="radio" name="stratawp_font_loading_mode" value="<?php echo esc_attr( self::MODE_SELF_HOSTED ); ?>" <?php checked( $font_loading_mode, self::MODE_SELF_HOSTED ); ?>>
									<strong><?php esc_html_e( 'Self-Hosted', 'stratawp' ); ?></strong>
									<span class="description" style="display: block; margin-left: 25px;">
										<?php esc_html_e( 'Use fonts bundled with your theme (better performance, use with @fontsource)', 'stratawp' ); ?>
									</span>
								</label>
								<br><br>
								<label>
									<input type="radio" name="stratawp_font_loading_mode" value="<?php echo esc_attr( self::MODE_DISABLED ); ?>" <?php checked( $font_loading_mode, self::MODE_DISABLED ); ?>>
									<strong><?php esc_html_e( 'Disabled', 'stratawp' ); ?></strong>
									<span class="description" style="display: block; margin-left: 25px;">
										<?php esc_html_e( 'No font loading or CSS variables (fully manual font management)', 'stratawp' ); ?>
									</span>
								</label>
							</fieldset>
							<?php if ( $font_loading_mode === self::MODE_SELF_HOSTED ) : ?>
								<div class="notice notice-info inline" style="margin-top: 15px; padding: 10px;">
									<p><strong><?php esc_html_e( 'Self-Hosted Mode Active', 'stratawp' ); ?></strong></p>
									<p><?php esc_html_e( 'CSS variables will still be output. Install fonts via @fontsource in your theme:', 'stratawp' ); ?></p>
									<code style="display: block; background: #f0f0f1; padding: 10px; margin-top: 5px;">
										pnpm add @fontsource/[font-name]<br>
										// Then import in your SCSS/JS
									</code>
								</div>
							<?php endif; ?>
						</td>
					</tr>
				</table>

				<!-- Font Selection (hidden in self-hosted/disabled modes) -->
				<div id="font-selection-section" style="display: <?php echo $font_loading_mode === self::MODE_GOOGLE_API ? 'block' : 'none'; ?>;">
					<h2><?php esc_html_e( 'Font Selection', 'stratawp' ); ?></h2>
					<table class="form-table" role="presentation">
						<!-- Font Mode Selection -->
						<tr>
							<th scope="row">
								<?php esc_html_e( 'Font Selection Mode', 'stratawp' ); ?>
							</th>
							<td>
								<fieldset>
									<label>
										<input type="radio" name="stratawp_font_mode" value="pairing" <?php checked( $font_mode, 'pairing' ); ?>>
										<strong><?php esc_html_e( 'Recommended Pairings', 'stratawp' ); ?></strong>
										<span class="description" style="display: block; margin-left: 25px;">
											<?php esc_html_e( 'Choose from expertly curated font combinations', 'stratawp' ); ?>
										</span>
									</label>
									<br><br>
									<label>
										<input type="radio" name="stratawp_font_mode" value="custom" <?php checked( $font_mode, 'custom' ); ?>>
										<strong><?php esc_html_e( 'Custom Fonts', 'stratawp' ); ?></strong>
										<span class="description" style="display: block; margin-left: 25px;">
											<?php esc_html_e( 'Select any Google Font with custom weights', 'stratawp' ); ?>
										</span>
									</label>
								</fieldset>
							</td>
						</tr>
					</table>
				</div>

				<!-- Recommended Pairings Section -->
				<div id="pairing-section" style="display: <?php echo $font_mode === 'pairing' ? 'block' : 'none'; ?>;">
					<h2><?php esc_html_e( 'Recommended Font Pairings', 'stratawp' ); ?></h2>
					<table class="form-table" role="presentation">
						<tr>
							<th scope="row">
								<label for="stratawp_font_pairing"><?php esc_html_e( 'Font Pairing', 'stratawp' ); ?></label>
							</th>
							<td>
								<select name="stratawp_font_pairing" id="stratawp_font_pairing" class="regular-text">
									<?php foreach ( $this->font_pairings as $key => $pairing ) : ?>
										<option value="<?php echo esc_attr( $key ); ?>" <?php selected( $current_pairing, $key ); ?>>
											<?php echo esc_html( $pairing['name'] . ' — ' . $pairing['description'] ); ?>
										</option>
									<?php endforeach; ?>
								</select>
								<p class="description">
									<?php esc_html_e( 'Select a pre-curated font combination', 'stratawp' ); ?>
								</p>

								<?php if ( isset( $this->font_pairings[ $current_pairing ] ) ) : ?>
									<div class="stratawp-font-preview">
										<h3><?php esc_html_e( 'Preview', 'stratawp' ); ?></h3>
										<div class="font-preview-heading" style="font-family: <?php echo esc_attr( $this->font_pairings[ $current_pairing ]['heading']['family'] ); ?>;">
											<?php echo esc_html( $this->font_pairings[ $current_pairing ]['heading']['family'] ); ?> (Headings)
										</div>
										<div class="font-preview-body" style="font-family: <?php echo esc_attr( $this->font_pairings[ $current_pairing ]['body']['family'] ); ?>;">
											<?php echo esc_html( $this->font_pairings[ $current_pairing ]['body']['family'] ); ?> (Body Text)
										</div>
									</div>
								<?php endif; ?>
							</td>
						</tr>
					</table>
				</div>

				<!-- Custom Fonts Section -->
				<div id="custom-section" style="display: <?php echo $font_mode === 'custom' ? 'block' : 'none'; ?>;">
					<h2><?php esc_html_e( 'Custom Font Selection', 'stratawp' ); ?></h2>
					<table class="form-table" role="presentation">
						<!-- Heading Font -->
						<tr>
							<th scope="row">
								<label for="stratawp_custom_heading_font"><?php esc_html_e( 'Heading Font', 'stratawp' ); ?></label>
							</th>
							<td>
								<select name="stratawp_custom_heading_font" id="stratawp_custom_heading_font" class="stratawp-font-select">
									<?php foreach ( $available_fonts as $font => $category ) : ?>
										<option value="<?php echo esc_attr( $font ); ?>" <?php selected( $custom_heading_font, $font ); ?>>
											<?php echo esc_html( $font ); ?> (<?php echo esc_html( $category ); ?>)
										</option>
									<?php endforeach; ?>
								</select>
								<p class="description"><?php esc_html_e( 'Font family for headings (h1-h6)', 'stratawp' ); ?> - <?php echo count( $available_fonts ); ?> fonts available</p>

								<fieldset style="margin-top: 10px;">
									<legend><?php esc_html_e( 'Font Weights:', 'stratawp' ); ?></legend>
									<!-- Hidden field to ensure array is sent even if no boxes checked -->
									<input type="hidden" name="stratawp_custom_heading_weights[]" value="">
									<?php foreach ( $available_weights as $weight => $label ) : ?>
										<label style="display: inline-block; margin-right: 15px;">
											<input type="checkbox" name="stratawp_custom_heading_weights[]" value="<?php echo esc_attr( (string) $weight ); ?>"
													<?php checked( in_array( $weight, $custom_heading_weights ) ); ?>>
											<?php echo esc_html( $weight . ' - ' . $label ); ?>
										</label>
									<?php endforeach; ?>
									<p class="description"><?php esc_html_e( 'Select which font weights to load (affects page performance)', 'stratawp' ); ?></p>
								</fieldset>
							</td>
						</tr>

						<!-- Body Font -->
						<tr>
							<th scope="row">
								<label for="stratawp_custom_body_font"><?php esc_html_e( 'Body Font', 'stratawp' ); ?></label>
							</th>
							<td>
								<select name="stratawp_custom_body_font" id="stratawp_custom_body_font" class="stratawp-font-select">
									<?php foreach ( $available_fonts as $font => $category ) : ?>
										<option value="<?php echo esc_attr( $font ); ?>" <?php selected( $custom_body_font, $font ); ?>>
											<?php echo esc_html( $font ); ?> (<?php echo esc_html( $category ); ?>)
										</option>
									<?php endforeach; ?>
								</select>
								<p class="description"><?php esc_html_e( 'Font family for body text and paragraphs', 'stratawp' ); ?> - <?php echo count( $available_fonts ); ?> fonts available</p>

								<fieldset style="margin-top: 10px;">
									<legend><?php esc_html_e( 'Font Weights:', 'stratawp' ); ?></legend>
									<!-- Hidden field to ensure array is sent even if no boxes checked -->
									<input type="hidden" name="stratawp_custom_body_weights[]" value="">
									<?php foreach ( $available_weights as $weight => $label ) : ?>
										<label style="display: inline-block; margin-right: 15px;">
											<input type="checkbox" name="stratawp_custom_body_weights[]" value="<?php echo esc_attr( (string) $weight ); ?>"
													<?php checked( in_array( $weight, $custom_body_weights ) ); ?>>
											<?php echo esc_html( $weight . ' - ' . $label ); ?>
										</label>
									<?php endforeach; ?>
									<p class="description"><?php esc_html_e( 'Select which font weights to load (affects page performance)', 'stratawp' ); ?></p>
								</fieldset>
							</td>
						</tr>

						<!-- Custom Font Preview -->
						<tr>
							<th scope="row"><?php esc_html_e( 'Preview', 'stratawp' ); ?></th>
							<td>
								<div class="stratawp-font-preview" id="custom-preview">
									<div class="font-preview-heading" style="font-family: '<?php echo esc_attr( $custom_heading_font ); ?>';">
										<?php echo esc_html( $custom_heading_font ); ?> (Headings)
									</div>
									<div class="font-preview-body" style="font-family: '<?php echo esc_attr( $custom_body_font ); ?>';">
										<?php echo esc_html( $custom_body_font ); ?> (Body Text)
									</div>
								</div>
							</td>
						</tr>
					</table>
				</div>

				<!-- Common Settings -->
				<h2><?php esc_html_e( 'Typography Settings', 'stratawp' ); ?></h2>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row">
							<label for="stratawp_base_font_size"><?php esc_html_e( 'Base Font Size (px)', 'stratawp' ); ?></label>
						</th>
						<td>
							<input type="number" name="stratawp_base_font_size" id="stratawp_base_font_size"
									value="<?php echo esc_attr( $base_font_size ); ?>"
									min="12" max="24" step="1" class="small-text">
							<p class="description">
								<?php esc_html_e( 'Base font size for body text (12-24px)', 'stratawp' ); ?>
							</p>
						</td>
					</tr>

					<tr>
						<th scope="row">
							<label for="stratawp_line_height"><?php esc_html_e( 'Line Height', 'stratawp' ); ?></label>
						</th>
						<td>
							<input type="number" name="stratawp_line_height" id="stratawp_line_height"
									value="<?php echo esc_attr( $line_height ); ?>"
									min="1.2" max="2.0" step="0.1" class="small-text">
							<p class="description">
								<?php esc_html_e( 'Line height for body text (1.2-2.0)', 'stratawp' ); ?>
							</p>
						</td>
					</tr>
				</table>

				<?php submit_button( __( 'Save Typography Settings', 'stratawp' ) ); ?>
			</form>
		</div>

		<script>
		jQuery(document).ready(function($) {
			// Toggle sections based on font loading mode
			$('input[name="stratawp_font_loading_mode"]').on('change', function() {
				var mode = $(this).val();
				if (mode === '<?php echo esc_js( self::MODE_GOOGLE_API ); ?>') {
					$('#font-selection-section').show();
					// Also show the appropriate sub-section
					var fontMode = $('input[name="stratawp_font_mode"]:checked').val();
					if (fontMode === 'pairing') {
						$('#pairing-section').show();
						$('#custom-section').hide();
					} else {
						$('#pairing-section').hide();
						$('#custom-section').show();
					}
				} else {
					$('#font-selection-section').hide();
					$('#pairing-section').hide();
					$('#custom-section').hide();
				}
			});

			// Toggle sections based on font mode
			$('input[name="stratawp_font_mode"]').on('change', function() {
				if ($(this).val() === 'pairing') {
					$('#pairing-section').show();
					$('#custom-section').hide();
				} else {
					$('#pairing-section').hide();
					$('#custom-section').show();
				}
			});

			// Update custom font preview
			$('#stratawp_custom_heading_font, #stratawp_custom_body_font').on('change', function() {
				var headingFont = $('#stratawp_custom_heading_font').val();
				var bodyFont = $('#stratawp_custom_body_font').val();

				$('#custom-preview .font-preview-heading')
					.css('font-family', "'" + headingFont + "'")
					.text(headingFont + ' (Headings)');

				$('#custom-preview .font-preview-body')
					.css('font-family', "'" + bodyFont + "'")
					.text(bodyFont + ' (Body Text)');
			});
		});
		</script>
		<?php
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
		wp_register_style( 'stratawp-typography-admin', false );
		wp_enqueue_style( 'stratawp-typography-admin' );

		// Add inline styles for preview and UI
		wp_add_inline_style(
			'stratawp-typography-admin',
			'
            .stratawp-font-preview {
                margin-top: 20px;
                padding: 20px;
                background: #f0f0f1;
                border-radius: 4px;
            }
            .stratawp-font-preview h3 {
                margin-top: 0;
                margin-bottom: 15px;
            }
            .font-preview-heading {
                font-size: 28px;
                font-weight: 700;
                margin-bottom: 15px;
                padding: 15px;
                background: white;
                border-radius: 4px;
            }
            .font-preview-body {
                font-size: 16px;
                padding: 15px;
                background: white;
                border-radius: 4px;
            }
            .select2-container {
                max-width: 500px;
            }
            .select2-container--default .select2-selection--single {
                height: 38px;
                padding: 4px;
            }
            .select2-container--default .select2-selection--single .select2-selection__rendered {
                line-height: 30px;
            }
            .stratawp-font-loading {
                display: inline-block;
                margin-left: 10px;
                color: #666;
            }
        '
		);

		// Add JavaScript for dynamic preview and Select2
		wp_add_inline_script(
			'select2',
			'
            jQuery(document).ready(function($) {
                var fontPairings = ' . wp_json_encode( $this->font_pairings ) . ';

                // Initialize Select2 on font dropdowns
                $(".stratawp-font-select").select2({
                    placeholder: "Select a font",
                    allowClear: false,
                    width: "100%"
                });

                // Pairing preview
                $("#stratawp_font_pairing").on("change", function() {
                    var selectedPairing = $(this).val();
                    var pairing = fontPairings[selectedPairing];

                    if (pairing) {
                        $(".font-preview-heading")
                            .css("font-family", "\'" + pairing.heading.family + "\', " + pairing.heading.category)
                            .text(pairing.heading.family + " (Headings)");

                        $(".font-preview-body")
                            .css("font-family", "\'" + pairing.body.family + "\', " + pairing.body.category)
                            .text(pairing.body.family + " (Body Text)");
                    }
                });

                // Custom font preview with dynamic loading
                function updateCustomPreview() {
                    var headingFont = $("#stratawp_custom_heading_font").val();
                    var bodyFont = $("#stratawp_custom_body_font").val();

                    // Show loading indicator
                    $("#custom-preview").append("<span class=\"stratawp-font-loading\">Loading fonts...</span>");

                    // Load fonts dynamically
                    var fontsToLoad = [];
                    if (headingFont) fontsToLoad.push(headingFont + ":wght@400;600;700");
                    if (bodyFont && bodyFont !== headingFont) fontsToLoad.push(bodyFont + ":wght@300;400;600");

                    if (fontsToLoad.length > 0) {
                        var fontUrl = "https://fonts.googleapis.com/css2?family=" +
                                      fontsToLoad.map(encodeURIComponent).join("&family=") +
                                      "&display=swap";

                        // Load font stylesheet
                        $("<link>")
                            .attr("rel", "stylesheet")
                            .attr("href", fontUrl)
                            .appendTo("head")
                            .on("load", function() {
                                // Update preview
                                $("#custom-preview .font-preview-heading")
                                    .css("font-family", "\'" + headingFont + "\'")
                                    .text(headingFont + " (Headings)");

                                $("#custom-preview .font-preview-body")
                                    .css("font-family", "\'" + bodyFont + "\'")
                                    .text(bodyFont + " (Body Text)");

                                // Remove loading indicator
                                $(".stratawp-font-loading").remove();
                            });
                    }
                }

                $("#stratawp_custom_heading_font, #stratawp_custom_body_font").on("change", updateCustomPreview);
            });
        '
		);
	}

	/**
	 * Sanitize font loading mode selection
	 *
	 * @param string $value Font loading mode
	 * @return string
	 */
	public function sanitize_font_loading_mode( string $value ): string {
		$valid_modes = array( self::MODE_GOOGLE_API, self::MODE_SELF_HOSTED, self::MODE_DISABLED );
		return in_array( $value, $valid_modes, true ) ? $value : self::MODE_DISABLED;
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
	 * The generic category of a custom font, without a remote request: the
	 * cached Google list when there is one, else the curated fallback list.
	 *
	 * @param string $family Font family name.
	 * @return string
	 */
	private function get_font_category( string $family ): string {
		$cached = get_transient( 'stratawp_google_fonts_list' );
		$fonts  = is_array( $cached ) ? $cached : $this->get_fallback_fonts();

		return (string) ( $fonts[ $family ]['category'] ?? 'sans-serif' );
	}

	/**
	 * The Google Fonts css2 URL for the selected fonts.
	 *
	 * @return string|null Null when both fonts are system fonts.
	 */
	public function get_google_fonts_url(): ?string {
		$fonts     = $this->get_selected_fonts();
		$available = 'custom' === get_option( 'stratawp_font_mode', 'pairing' ) ? $this->get_available_fonts() : null;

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

		$response = wp_remote_get(
			$url,
			array(
				'timeout'    => 10,
				'user-agent' => self::WOFF2_USER_AGENT,
			)
		);

		if ( is_wp_error( $response ) || 200 !== (int) wp_remote_retrieve_response_code( $response ) ) {
			return;
		}

		$faces = self::parse_font_faces( wp_remote_retrieve_body( $response ) );
		if ( empty( $faces ) ) {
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
	private function get_resolved_google_faces(): ?array {
		$stored = get_option( self::GOOGLE_FACES_OPTION, array() );
		$url    = $this->get_google_fonts_url();

		if ( null === $url || ! is_array( $stored ) || ( $stored['url'] ?? null ) !== $url || ! is_array( $stored['faces'] ?? null ) ) {
			return null;
		}

		return $stored['faces'];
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
		return apply_filters( 'stratawp_font_faces', $faces, $family, $this->get_font_loading_mode() );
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

		if ( self::MODE_SELF_HOSTED === $mode ) {
			return $this->get_self_hosted_faces( $font['family'], $font['weights'] );
		}

		$faces = array_values( $resolved[ $font['family'] ] ?? array() );

		/** This filter is documented in get_self_hosted_faces(). */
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
	public function filter_theme_json( $data ) {
		if ( ! is_object( $data ) || ! method_exists( $data, 'get_data' ) || ! method_exists( $data, 'update_with' ) ) {
			return $data;
		}

		$base  = $this->get_base_theme_data( (array) $data->get_data() );
		$mode  = $this->get_font_loading_mode();
		$fonts = $this->get_selected_fonts();

		$heading = $fonts['heading'];
		$body    = $fonts['body'];

		$resolved = self::MODE_GOOGLE_API === $mode ? $this->get_resolved_google_faces() : null;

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
