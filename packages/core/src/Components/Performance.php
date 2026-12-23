<?php
/**
 * Performance Component
 *
 * @package StrataWP
 */

namespace StrataWP\Components;

use StrataWP\ComponentInterface;

/**
 * Performance optimizations
 */
class Performance implements ComponentInterface {
	/**
	 * WordPress's navigation script, and the runtime it needs.
	 */
	private const NAVIGATION_VIEW = '@wordpress/block-library/navigation/view';
	private const INTERACTIVITY   = '@wordpress/interactivity';

	/**
	 * Whether a rendered menu has submenus, which need the script before a click.
	 *
	 * @var bool
	 */
	private bool $has_submenus = false;

	/**
	 * Whether this page loads the navigation script on demand.
	 *
	 * @var bool
	 */
	private bool $navigation_deferred = false;

	/**
	 * {@inheritdoc}
	 */
	public function get_slug(): string {
		return 'performance';
	}

	/**
	 * {@inheritdoc}
	 */
	public function initialize(): void {
		add_action( 'wp_head', array( $this, 'add_resource_hints' ), 1 );
		add_filter( 'script_loader_tag', array( $this, 'add_async_defer' ), 10, 3 );
		add_action( 'wp_enqueue_scripts', array( $this, 'remove_wp_bloat' ) );
		add_filter( 'render_block_core/navigation', array( $this, 'note_navigation' ) );
		// Before WordPress prints the import map at 10; block templates have rendered by then.
		add_action( 'wp_head', array( $this, 'maybe_defer_navigation' ), 9 );
		add_action( 'wp_footer', array( $this, 'print_navigation_loader' ) );
	}

	/**
	 * Note whether a rendered navigation block has submenus
	 *
	 * @param string $content Rendered block.
	 * @return string The block, unchanged.
	 */
	public function note_navigation( string $content ): string {
		if ( str_contains( $content, 'has-child' ) ) {
			$this->has_submenus = true;
		}

		return $content;
	}

	/**
	 * Load the navigation script on demand
	 *
	 * WordPress loads the Interactivity runtime and the navigation script (about
	 * 18 KB gzip) on every page with a responsive menu, but a menu without
	 * submenus uses them only when its overlay opens. With the
	 * `stratawp_lazy_navigation` filter on, they load when a visitor reaches for
	 * the menu button. Nothing changes when a menu has submenus, when another
	 * module on the page needs the runtime, or before WordPress 7.0.
	 */
	public function maybe_defer_navigation(): void {
		if ( ! apply_filters( 'stratawp_lazy_navigation', false ) || $this->has_submenus ) {
			return;
		}

		$modules = wp_script_modules();
		// WordPress 7.0 added get_registered(), and 6.9 get_queue().
		if ( ! is_callable( array( $modules, 'get_registered' ) ) ) {
			return;
		}

		$queue = $modules->get_queue();
		if ( ! in_array( self::NAVIGATION_VIEW, $queue, true ) ) {
			return;
		}

		$ids = array_values( array_diff( $queue, array( self::NAVIGATION_VIEW ) ) );
		for ( $i = 0; isset( $ids[ $i ] ); $i++ ) {
			if ( self::INTERACTIVITY === $ids[ $i ] ) {
				return;
			}
			foreach ( $modules->get_registered( $ids[ $i ] )['dependencies'] ?? array() as $dependency ) {
				if ( 'static' === $dependency['import'] && ! in_array( $dependency['id'], $ids, true ) ) {
					$ids[] = $dependency['id'];
				}
			}
		}

		wp_dequeue_script_module( self::NAVIGATION_VIEW );
		// No file of its own: the dynamic dependency puts both modules in the import map.
		wp_register_script_module(
			'stratawp/lazy-navigation',
			'',
			array(
				array(
					'id'     => self::NAVIGATION_VIEW,
					'import' => 'dynamic',
				),
			)
		);
		wp_enqueue_script_module( 'stratawp/lazy-navigation' );
		$this->navigation_deferred = true;
	}

	/**
	 * Print the script that loads the navigation script on demand
	 *
	 * Hovering, touching or focusing the menu button starts the download. A click
	 * that arrives before the script is ready is repeated until the menu opens.
	 */
	public function print_navigation_loader(): void {
		if ( ! $this->navigation_deferred ) {
			return;
		}

		wp_print_inline_script_tag(
			<<<'JS'
(function(d){
var ready,replay,loading,button=function(e){return e.target.closest&&e.target.closest(".wp-block-navigation__responsive-container-open")};
function load(){return loading||(loading=import("@wordpress/block-library/navigation/view").catch(function(){loading=0;throw 0}))}
function warm(e){if(!ready&&button(e))load().catch(function(){})}
d.addEventListener("pointerover",warm,{passive:true});
d.addEventListener("focusin",warm);
d.addEventListener("click",function(e){
var b=button(e);
if(!b||ready||replay)return;
e.preventDefault();e.stopPropagation();
load().then(function(){
var menu=b.parentNode.querySelector(".wp-block-navigation__responsive-container"),tries=0,
seen=new MutationObserver(function(){if(menu.classList.contains("is-menu-open"))done()});
function done(){ready=1;seen.disconnect()}
seen.observe(menu,{attributes:true,attributeFilter:["class"]});
(function open(){
if(ready)return;
if(tries++>120)return done();
replay=1;b.click();replay=0;requestAnimationFrame(open)
})()
}).catch(function(){})
},true)
})(document);
JS
		);
	}

	/**
	 * Add resource hints
	 */
	public function add_resource_hints(): void {
		// DNS prefetch for external resources
		$hints = apply_filters( 'stratawp_dns_prefetch_hints', array() );

		foreach ( $hints as $hint ) {
			printf( '<link rel="dns-prefetch" href="%s">' . "\n", esc_url( $hint ) );
		}

		// Preconnect hints — only emit when explicitly requested
		$preconnect = apply_filters( 'stratawp_preconnect_hints', array() );

		foreach ( $preconnect as $hint ) {
			if ( is_array( $hint ) ) {
				printf(
					'<link rel="preconnect" href="%s"%s>' . "\n",
					esc_url( $hint['href'] ),
					! empty( $hint['crossorigin'] ) ? ' crossorigin' : ''
				);
			} else {
				printf( '<link rel="preconnect" href="%s">' . "\n", esc_url( $hint ) );
			}
		}
	}

	/**
	 * Add async/defer to scripts
	 *
	 * @param string $tag    Script tag.
	 * @param string $handle Script handle.
	 * @param string $src    Script source.
	 * @return string
	 */
	public function add_async_defer( string $tag, string $handle, string $src ): string {
		$async_scripts = apply_filters( 'stratawp_async_scripts', array() );
		if ( in_array( $handle, $async_scripts, true ) ) {
			return str_replace( '<script ', '<script async ', $tag );
		}

		$defer_scripts = apply_filters( 'stratawp_defer_scripts', array( 'stratawp-main' ) );
		if ( in_array( $handle, $defer_scripts, true ) ) {
			return str_replace( '<script ', '<script defer ', $tag );
		}

		return $tag;
	}

	/**
	 * Remove WordPress bloat
	 */
	public function remove_wp_bloat(): void {
		// Remove emoji scripts
		remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
		remove_action( 'wp_print_styles', 'print_emoji_styles' );

		// Remove block library CSS (if not using WordPress blocks)
		if ( ! apply_filters( 'stratawp_use_block_library', true ) ) {
			wp_dequeue_style( 'wp-block-library' );
			wp_dequeue_style( 'wp-block-library-theme' );
		}

		// Remove global styles (if using custom styles)
		if ( ! apply_filters( 'stratawp_use_global_styles', true ) ) {
			wp_dequeue_style( 'global-styles' );
		}
	}
}
