<?php
/**
 * Main Theme Class
 *
 * @package StrataWP
 */

namespace StrataWP;

use InvalidArgumentException;

/**
 * Main theme class for StrataWP
 *
 * Manages theme initialization, components, and template tags.
 */
class Theme {
	/**
	 * StrataWP framework version, kept equal to the @stratawp/cli package version.
	 */
	public const VERSION = '3.0.0';

	/**
	 * Theme components
	 *
	 * @var ComponentInterface[]
	 */
	protected array $components = array();

	/**
	 * Template tags instance
	 *
	 * @var TemplateTags
	 */
	protected TemplateTags $template_tags;

	/**
	 * Theme instance
	 *
	 * @var Theme|null
	 */
	private static ?Theme $instance = null;

	/**
	 * Constructor
	 *
	 * @param ComponentInterface[] $components Theme components.
	 */
	public function __construct( array $components = array() ) {
		if ( empty( $components ) ) {
			$components = $this->get_default_components();
		}

		/**
		 * Filter the list of theme components before registration.
		 *
		 * Allows child themes and plugins to add, remove, or replace components.
		 *
		 * @param ComponentInterface[] $components Theme components.
		 */
		$components = apply_filters( 'stratawp_theme_components', $components );

		// Validate and register components
		foreach ( $components as $component ) {
			if ( ! $component instanceof ComponentInterface ) {
				throw new InvalidArgumentException(
					sprintf(
						'Component must implement ComponentInterface, %s given',
						esc_html( get_class( $component ) )
					)
				);
			}

			$this->components[ $component->get_slug() ] = $component;
		}

		// Initialize template tags
		$templating_components = array_filter(
			$this->components,
			fn( $component ) => $component instanceof TemplatingComponentInterface
		);

		$this->template_tags = new TemplateTags( $templating_components );

		self::$instance = $this;
	}

	/**
	 * Get theme instance
	 *
	 * @return Theme
	 */
	public static function instance(): Theme {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}

		return self::$instance;
	}

	/**
	 * Initialize the theme
	 *
	 * Hooks all components into WordPress
	 */
	public function initialize(): void {
		foreach ( $this->components as $component ) {
			$component->initialize();
		}

		add_action( 'wp_print_footer_scripts', array( $this, 'print_console_credit' ) );

		/**
		 * Fires after theme initialization
		 *
		 * @param Theme $theme Theme instance
		 */
		do_action( 'stratawp_initialized', $this );
	}

	/**
	 * Print the framework credit to the browser console on the front end.
	 *
	 * The credit names no version, so it does not tell visitors which release
	 * a site runs. It prints through wp_print_inline_script_tag(), so CSP nonce
	 * filters apply. Return false from `stratawp_console_credit` to turn it off.
	 */
	public function print_console_credit(): void {
		/**
		 * Filter whether the front end logs the StrataWP credit to the browser console.
		 *
		 * @param bool $enabled Whether to print the credit. Default true.
		 */
		if ( ! apply_filters( 'stratawp_console_credit', true ) ) {
			return;
		}

		$message = 'This site proudly runs on the StrataWP theme framework';

		wp_print_inline_script_tag( 'console.info(' . wp_json_encode( $message ) . ');' );
	}

	/**
	 * Get template tags
	 *
	 * @return TemplateTags
	 */
	public function template_tags(): TemplateTags {
		return $this->template_tags;
	}

	/**
	 * Get a component by slug
	 *
	 * @param string $slug Component slug.
	 * @return ComponentInterface
	 * @throws InvalidArgumentException If component doesn't exist.
	 */
	public function component( string $slug ): ComponentInterface {
		if ( ! isset( $this->components[ $slug ] ) ) {
			throw new InvalidArgumentException(
				sprintf( 'Component "%s" not found', esc_html( $slug ) )
			);
		}

		return $this->components[ $slug ];
	}

	/**
	 * Get all components
	 *
	 * @return ComponentInterface[]
	 */
	public function components(): array {
		return $this->components;
	}

	/**
	 * Get default theme components
	 *
	 * @return ComponentInterface[]
	 */
	protected function get_default_components(): array {
		return array(
			new Components\Setup(),
			new Components\Assets(),
			new Components\Blocks(),
			new Components\BlockStyles(),
			new Components\Performance(),
			new Components\Accessibility(),
			new Components\ConditionalStyles(),
			new Components\ImageSizes(),
			new Components\CriticalCss(),
		);
	}
}
