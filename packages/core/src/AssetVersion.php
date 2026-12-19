<?php
/**
 * Asset versions from file contents
 *
 * @package StrataWP
 */

namespace StrataWP;

/**
 * Builds the `ver` for an enqueued file from its contents, so the URL stays
 * the same across builds that produce the same file and changes when the
 * file changes. A modification time changes on every build, which makes
 * browsers download unchanged files again.
 */
final class AssetVersion {
	/**
	 * Versions already computed in this request, by path.
	 *
	 * @var array<string, string>
	 */
	private static array $cache = array();

	/**
	 * Version for a file: the first 12 hex characters of its SHA-256.
	 *
	 * @param string $path     Absolute file path.
	 * @param string $fallback Version when the file cannot be read.
	 */
	public static function of( string $path, string $fallback = '1.0.0' ): string {
		if ( isset( self::$cache[ $path ] ) ) {
			return self::$cache[ $path ];
		}

		$hash = is_file( $path ) ? hash_file( 'sha256', $path ) : false;

		if ( false === $hash ) {
			return $fallback;
		}

		self::$cache[ $path ] = substr( $hash, 0, 12 );

		return self::$cache[ $path ];
	}

	/**
	 * Forget computed versions (for tests and long-running processes).
	 */
	public static function reset(): void {
		self::$cache = array();
	}
}
