<?php
/**
 * Composer-free autoloader for StrataWP core.
 *
 * Themes scaffolded by the StrataWP CLI ship core inside the theme at
 * vendor/stratawp/core and require this file from functions.php, so they
 * boot without running Composer. A Composer autoloader, when present, can
 * load the same classes; registering both is harmless.
 *
 * @package StrataWP
 */

if ( ! function_exists( 'stratawp_autoload_psr4' ) ) {
	/**
	 * Register a PSR-4 autoloader for one namespace prefix.
	 *
	 * @param string $prefix   Namespace prefix with a trailing backslash, e.g. 'StrataWP\\'.
	 * @param string $base_dir Directory that holds the prefix's classes.
	 */
	function stratawp_autoload_psr4( string $prefix, string $base_dir ): void {
		$base_dir = rtrim( $base_dir, '/\\' ) . '/';
		spl_autoload_register(
			static function ( string $class_name ) use ( $prefix, $base_dir ): void {
				if ( 0 !== strncmp( $class_name, $prefix, strlen( $prefix ) ) ) {
					return;
				}
				$file = $base_dir . str_replace( '\\', '/', substr( $class_name, strlen( $prefix ) ) ) . '.php';
				if ( is_readable( $file ) ) {
					require_once $file;
				}
			}
		);
	}
}

stratawp_autoload_psr4( 'StrataWP\\', __DIR__ . '/src/' );
