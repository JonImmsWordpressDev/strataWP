<?php
/**
 * Updates Component
 *
 * Checks a GitHub repository for new releases and integrates with
 * WordPress's built-in theme update system. When a newer version
 * is found, WordPress displays an update notification in the dashboard
 * and provides one-click update via the standard updater.
 *
 * Usage:
 *   $updates = new Updates( 'JonImmsWordpressDev/strataWP' );
 *   // or override the zip asset name:
 *   $updates = new Updates( 'owner/repo', 'my-theme.zip' );
 *   // and verify an Ed25519 signature (base64 public key):
 *   $updates = new Updates( 'owner/repo', 'my-theme.zip', 'base64-public-key' );
 *
 * The component expects GitHub Releases to:
 *   1. Use semantic version tags (e.g., v1.0.0 or 1.0.0)
 *   2. Attach a built theme .zip as a release asset
 *   3. Attach its SHA-256 checksum as `<zip name>.sha256` (the output of
 *      `sha256sum <zip>`). An update whose zip does not match, or that has
 *      no checksum asset, is refused before WordPress installs it.
 *   4. With a public key configured (constructor or the
 *      `stratawp_update_public_key` filter), attach `<zip name>.sig`: the
 *      base64 Ed25519 detached signature of the zip. A release with no valid
 *      signature is then neither offered nor installed. Without a key, updates
 *      are checked against the checksum only.
 *
 * @package StrataWP
 */

namespace StrataWP\Components;

use StrataWP\ComponentInterface;

/**
 * GitHub-based theme update checker
 */
class Updates implements ComponentInterface {
	/**
	 * GitHub repository (owner/repo)
	 *
	 * @var string
	 */
	protected string $repository;

	/**
	 * Expected zip asset name in GitHub releases
	 *
	 * @var string
	 */
	protected string $zip_asset_name;

	/**
	 * Base64 Ed25519 public key that release zips must be signed with ('' = none)
	 *
	 * @var string
	 */
	protected string $public_key;

	/**
	 * Cache key for GitHub release data, one per repository
	 *
	 * @var string
	 */
	protected string $cache_key;

	/**
	 * Cache TTL in seconds (6 hours)
	 *
	 * @var int
	 */
	protected int $cache_ttl = 6 * HOUR_IN_SECONDS;

	/**
	 * Constructor
	 *
	 * @param string $repository    GitHub repository in "owner/repo" format.
	 * @param string $zip_asset_name Expected zip filename in release assets.
	 * @param string $public_key     Base64 Ed25519 public key release zips are signed with.
	 */
	public function __construct( string $repository = '', string $zip_asset_name = '', string $public_key = '' ) {
		$this->repository     = $repository;
		$this->zip_asset_name = $zip_asset_name;
		$this->public_key     = $public_key;
		$this->cache_key      = self::cache_key_for( $repository );
	}

	/**
	 * The release transient for a repository
	 *
	 * Each repository gets its own, so a parent and a child theme (or two
	 * components) updating from different repositories never share a release.
	 *
	 * @param string $repository GitHub repository in "owner/repo" format.
	 * @return string
	 */
	public static function cache_key_for( string $repository ): string {
		return 'stratawp_github_release_' . md5( strtolower( $repository ) );
	}

	/**
	 * {@inheritdoc}
	 */
	public function get_slug(): string {
		return 'updates';
	}

	/**
	 * {@inheritdoc}
	 */
	public function initialize(): void {
		if ( empty( $this->repository ) ) {
			return;
		}

		add_filter( 'pre_set_site_transient_update_themes', array( $this, 'check_for_update' ) );
		add_filter( 'themes_api', array( $this, 'theme_info' ), 10, 3 );
		add_action( 'admin_notices', array( $this, 'show_update_notice' ) );
		add_filter( 'upgrader_pre_download', array( $this, 'verified_download' ), 10, 3 );
	}

	/**
	 * Check GitHub for a newer release
	 *
	 * Hooks into WordPress theme update check. If a newer version
	 * exists on GitHub, injects it into the update transient so
	 * WordPress shows the standard "Update available" UI.
	 *
	 * @param object $transient Theme update transient.
	 * @return object
	 *
	 * @phpstan-param \stdClass $transient
	 * @phpstan-return \stdClass
	 */
	public function check_for_update( object $transient ): object {
		if ( empty( $transient->checked ) ) {
			return $transient;
		}

		$release = $this->get_latest_release();

		if ( ! $release || ! $this->is_verifiable( $release ) ) {
			return $transient;
		}

		$theme_slug      = get_template();
		$current_version = $transient->checked[ $theme_slug ] ?? $this->get_parent_theme()->get( 'Version' );
		$remote_version  = $release['version'];

		if ( version_compare( $remote_version, $current_version, '>' ) ) {
			$transient->response[ $theme_slug ] = array(
				'theme'       => $theme_slug,
				'new_version' => $remote_version,
				'url'         => $release['html_url'],
				'package'     => $release['zip_url'],
			);
		}

		return $transient;
	}

	/**
	 * Provide theme info for the WordPress update details modal
	 *
	 * @param false|object|array<string, mixed> $result Result from themes_api.
	 * @param string                            $action API action.
	 * @param object                            $args   API arguments.
	 * @return false|object|array<string, mixed>
	 */
	public function theme_info( $result, string $action, object $args ) {
		if ( 'theme_information' !== $action ) {
			return $result;
		}

		$theme_slug = get_template();

		if ( ! isset( $args->slug ) || $args->slug !== $theme_slug ) {
			return $result;
		}

		$release = $this->get_latest_release();

		if ( ! $release ) {
			return $result;
		}

		$theme = $this->get_parent_theme();

		return (object) array(
			'name'          => $theme->get( 'Name' ),
			'slug'          => $theme_slug,
			'version'       => $release['version'],
			'author'        => $theme->get( 'Author' ),
			'homepage'      => $theme->get( 'ThemeURI' ),
			'download_link' => $release['zip_url'],
			'sections'      => array(
				'description' => $theme->get( 'Description' ),
				'changelog'   => $release['body'],
			),
		);
	}

	/**
	 * Show an admin notice when an update is available
	 *
	 * Only displays on the themes page for users who can update themes.
	 */
	public function show_update_notice(): void {
		if ( ! current_user_can( 'update_themes' ) ) {
			return;
		}

		$screen = get_current_screen();

		if ( ! $screen || 'themes' !== $screen->id ) {
			return;
		}

		$release = $this->get_latest_release();

		if ( ! $release || ! $this->is_verifiable( $release ) ) {
			return;
		}

		$theme           = $this->get_parent_theme();
		$current_version = $theme->get( 'Version' );

		if ( ! version_compare( $release['version'], $current_version, '>' ) ) {
			return;
		}

		$update_url = wp_nonce_url(
			admin_url( 'update.php?action=upgrade-theme&theme=' . get_template() ),
			'upgrade-theme_' . get_template()
		);

		printf(
			'<div class="notice notice-warning is-dismissible"><p>%s <a href="%s" class="button button-primary" style="margin-left: 10px;">%s</a></p>%s</div>',
			sprintf(
				/* translators: 1: theme name, 2: new version number */
				esc_html__( 'A new version of %1$s is available (%2$s).', 'stratawp' ),
				'<strong>' . esc_html( $theme->get( 'Name' ) ) . '</strong>',
				esc_html( $release['version'] )
			),
			esc_url( $update_url ),
			esc_html__( 'Update Now', 'stratawp' ),
			'' === $this->get_public_key()
				? '<p>' . esc_html__( 'This update is checked against its SHA-256 checksum only, which proves the download is intact but not who published it. Configure the release public key to verify its signature.', 'stratawp' ) . '</p>'
				: ''
		);
	}

	/**
	 * The theme this component updates
	 *
	 * Releases ship the parent (template) theme, so with a child theme
	 * active its headers must come from the parent, not the stylesheet.
	 *
	 * @return \WP_Theme
	 */
	protected function get_parent_theme() {
		return wp_get_theme( get_template() );
	}

	/**
	 * The base64 Ed25519 public key release zips must be signed with
	 *
	 * Filterable with `stratawp_update_public_key` (`$key, $repository`), so
	 * a theme can opt in without changing how the component is created.
	 *
	 * @return string '' when signatures are not checked.
	 */
	protected function get_public_key(): string {
		return trim( (string) apply_filters( 'stratawp_update_public_key', $this->public_key, $this->repository ) );
	}

	/**
	 * Whether a release carries what an install needs to verify it
	 *
	 * A release missing its checksum asset, or its signature asset while a
	 * public key is configured, is never offered: the install would be refused.
	 *
	 * @param array<string, mixed> $release Release data from get_latest_release().
	 * @return bool
	 */
	protected function is_verifiable( array $release ): bool {
		if ( '' === (string) ( $release['checksum_url'] ?? '' ) ) {
			return false;
		}

		return '' === $this->get_public_key() || '' !== (string) ( $release['signature_url'] ?? '' );
	}

	/**
	 * GET a GitHub URL through the WordPress HTTP API
	 *
	 * Redirects are followed here rather than by the HTTP API, so the token
	 * (STRATAWP_GITHUB_TOKEN, for private repositories) is only ever sent to
	 * api.github.com and never to the storage host a release asset
	 * redirects to.
	 *
	 * @param string      $url      URL to fetch.
	 * @param string      $accept   Accept header.
	 * @param string|null $filename Stream the body to this file instead of memory.
	 * @return array<string, mixed>|\WP_Error The HTTP API response for a 200, or an error.
	 */
	protected function github_get( string $url, string $accept, ?string $filename = null ) {
		$token = defined( 'STRATAWP_GITHUB_TOKEN' ) ? (string) STRATAWP_GITHUB_TOKEN : '';

		for ( $redirects = 0; $redirects <= 5; $redirects++ ) {
			$headers = array(
				'Accept'     => $accept,
				'User-Agent' => 'StrataWP-Update-Checker',
			);
			if ( '' !== $token && 'api.github.com' === wp_parse_url( $url, PHP_URL_HOST ) ) {
				$headers['Authorization'] = 'Bearer ' . $token;
			}

			$args = array(
				'timeout'     => null === $filename ? 10 : 300,
				'redirection' => 0,
				'headers'     => $headers,
			);
			if ( null !== $filename ) {
				$args['stream']   = true;
				$args['filename'] = $filename;
			}

			$response = wp_safe_remote_get( $url, $args );
			if ( is_wp_error( $response ) ) {
				return $response;
			}

			$code = (int) wp_remote_retrieve_response_code( $response );
			if ( in_array( $code, array( 301, 302, 303, 307, 308 ), true ) ) {
				$location = wp_remote_retrieve_header( $response, 'location' );
				// Several Location headers come back as an array: no single target to follow.
				if ( ! is_string( $location ) || '' === $location ) {
					break;
				}
				$url = $location;
				continue;
			}

			if ( 200 !== $code ) {
				return new \WP_Error(
					'stratawp_update_http',
					sprintf( 'GitHub request failed (HTTP %d).', $code )
				);
			}

			return $response;
		}

		return new \WP_Error( 'stratawp_update_http', 'GitHub request failed (too many redirects).' );
	}

	/**
	 * Make a GET request to the GitHub API and decode the JSON
	 *
	 * @param string $url GitHub API URL.
	 * @return array<mixed>|null Decoded JSON response or null on failure.
	 */
	protected function github_api_get( string $url ): ?array {
		$response = $this->github_get( $url, 'application/vnd.github.v3+json' );
		if ( is_wp_error( $response ) ) {
			return null;
		}

		$data = json_decode( (string) wp_remote_retrieve_body( $response ), true );

		return is_array( $data ) ? $data : null;
	}

	/**
	 * Download this repository's release zip and verify its checksum
	 *
	 * Runs on `upgrader_pre_download`. For the release package this
	 * component offered, it downloads the zip and the `<zip>.sha256` asset
	 * published next to it, and hands WordPress the file only when the
	 * SHA-256 matches. A mismatch or a missing checksum refuses the update
	 * with a WP_Error, which WordPress shows on the update screen.
	 *
	 * @param bool|\WP_Error|string $reply    Whether to short-circuit the download.
	 * @param string                $package  The package URL.
	 * @param \WP_Upgrader|null     $upgrader The upgrader instance.
	 * @return bool|string|\WP_Error
	 */
	public function verified_download( $reply, string $package, $upgrader = null ) {
		if ( false !== $reply || ! $this->is_own_package( $package ) ) {
			return $reply;
		}

		$release = $this->get_latest_release();
		if ( is_array( $release ) && ! array_key_exists( 'signature_url', $release ) ) {
			// Cached before checksums or signatures were tracked: fetch the release again.
			delete_transient( $this->cache_key );
			$release = $this->get_latest_release();
		}

		$checksum_url = is_array( $release ) ? (string) ( $release['checksum_url'] ?? '' ) : '';
		if ( ! is_array( $release ) || $release['zip_url'] !== $package || '' === $checksum_url ) {
			return new \WP_Error(
				'stratawp_checksum_missing',
				'Update refused: the release has no .sha256 checksum asset for its zip, so the download cannot be verified.'
			);
		}

		$expected = $this->fetch_checksum( $checksum_url );
		if ( null === $expected ) {
			return new \WP_Error(
				'stratawp_checksum_missing',
				'Update refused: the release checksum could not be downloaded or read.'
			);
		}

		$tmpfile  = wp_tempnam( 'stratawp-update' );
		$response = $this->github_get( $package, 'application/octet-stream', $tmpfile );
		if ( is_wp_error( $response ) ) {
			wp_delete_file( $tmpfile );
			return new \WP_Error( 'download_failed', $response->get_error_message() );
		}

		$actual = hash_file( 'sha256', $tmpfile );
		if ( false === $actual || ! hash_equals( $expected, $actual ) ) {
			wp_delete_file( $tmpfile );
			return new \WP_Error(
				'stratawp_checksum_mismatch',
				'Update refused: the downloaded zip does not match the SHA-256 checksum published with the release.'
			);
		}

		$signature_error = $this->check_signature( $release, $tmpfile );
		if ( null !== $signature_error ) {
			wp_delete_file( $tmpfile );
			return $signature_error;
		}

		return $tmpfile;
	}

	/**
	 * Verify the downloaded zip against the release's Ed25519 signature
	 *
	 * Fails closed: with a public key configured, a missing, unreadable or
	 * invalid signature, or a malformed key, refuses the update. Without a
	 * key nothing is checked.
	 *
	 * @param array<string, mixed> $release Release data from get_latest_release().
	 * @param string               $file    Downloaded zip.
	 * @return \WP_Error|null Null when the update may go ahead.
	 */
	protected function check_signature( array $release, string $file ): ?\WP_Error {
		$key = $this->get_public_key();
		if ( '' === $key ) {
			return null;
		}

		$public_key = base64_decode( $key, true ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_decode -- decodes the configured public key, not code.
		if ( false === $public_key || 32 !== strlen( $public_key ) ) {
			return new \WP_Error(
				'stratawp_signature_key_invalid',
				'Update refused: the configured release public key is not a base64 Ed25519 public key.'
			);
		}

		$signature_url = (string) ( $release['signature_url'] ?? '' );
		if ( '' === $signature_url ) {
			return new \WP_Error(
				'stratawp_signature_missing',
				'Update refused: the release has no .sig signature asset for its zip, and this theme requires signed updates.'
			);
		}

		$response  = $this->github_get( $signature_url, 'application/octet-stream' );
		$signature = is_wp_error( $response ) ? null : self::parse_signature( (string) wp_remote_retrieve_body( $response ) );
		if ( null === $signature ) {
			return new \WP_Error(
				'stratawp_signature_missing',
				'Update refused: the release signature could not be downloaded or read.'
			);
		}

		$contents = file_get_contents( $file ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- local temp file.
		if ( false === $contents || ! self::verify_signature( $contents, $signature, $public_key ) ) {
			return new \WP_Error(
				'stratawp_signature_invalid',
				'Update refused: the downloaded zip is not signed by the release key this theme trusts.'
			);
		}

		return null;
	}

	/**
	 * Read a raw Ed25519 signature from a `.sig` asset (base64, whitespace allowed)
	 *
	 * @param string $contents Signature file contents.
	 * @return string|null The 64-byte signature, or null if there is none.
	 */
	public static function parse_signature( string $contents ): ?string {
		$signature = base64_decode( (string) preg_replace( '/\s+/', '', $contents ), true ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_decode -- decodes the release signature, not code.
		if ( false === $signature || 64 !== strlen( $signature ) ) {
			return null;
		}

		return $signature;
	}

	/**
	 * Check a detached Ed25519 signature
	 *
	 * @param string $message    Signed bytes.
	 * @param string $signature  Raw 64-byte signature.
	 * @param string $public_key Raw 32-byte public key.
	 * @return bool
	 */
	public static function verify_signature( string $message, string $signature, string $public_key ): bool {
		if ( '' === $signature || '' === $public_key ) {
			return false;
		}

		try {
			return sodium_crypto_sign_verify_detached( $signature, $message, $public_key );
		} catch ( \SodiumException $e ) {
			return false;
		}
	}

	/**
	 * Whether a package URL is a release asset of this component's repository
	 *
	 * @param string $package Package URL.
	 * @return bool
	 */
	protected function is_own_package( string $package ): bool {
		return str_starts_with( $package, 'https://api.github.com/repos/' . $this->repository . '/' );
	}

	/**
	 * Download a `.sha256` asset and return the lowercase hex digest it holds
	 *
	 * Accepts `sha256sum` output (`<hex>  <file>`) or a bare digest.
	 *
	 * @param string $url Checksum asset URL.
	 * @return string|null
	 */
	protected function fetch_checksum( string $url ): ?string {
		$response = $this->github_get( $url, 'application/octet-stream' );
		if ( is_wp_error( $response ) ) {
			return null;
		}

		return self::parse_checksum( (string) wp_remote_retrieve_body( $response ) );
	}

	/**
	 * Read the SHA-256 digest from a checksum file's contents
	 *
	 * @param string $contents Checksum file contents.
	 * @return string|null Lowercase hex digest, or null if there is none.
	 */
	public static function parse_checksum( string $contents ): ?string {
		if ( ! preg_match( '/^\s*([a-fA-F0-9]{64})(?:\s|$)/', $contents, $matches ) ) {
			return null;
		}

		return strtolower( $matches[1] );
	}

	/**
	 * Get the latest release from GitHub
	 *
	 * Results are cached for 6 hours to avoid hitting the GitHub API
	 * rate limit on every admin page load.
	 *
	 * @return array{version: string, html_url: string, zip_url: string, checksum_url: string, signature_url: string, body: string}|null
	 */
	protected function get_latest_release(): ?array {
		$cached = get_transient( $this->cache_key );

		if ( false !== $cached ) {
			return $cached ?: null;
		}

		$url = sprintf(
			'https://api.github.com/repos/%s/releases/latest',
			$this->repository
		);

		$data = $this->github_api_get( $url );

		if ( ! $data ) {
			set_transient( $this->cache_key, '', $this->cache_ttl );
			return null;
		}

		if ( empty( $data['tag_name'] ) ) {
			set_transient( $this->cache_key, '', $this->cache_ttl );
			return null;
		}

		// Strip leading 'v' from tag (v1.0.0 -> 1.0.0)
		$version = ltrim( $data['tag_name'], 'v' );

		// Find the zip asset in release assets
		$assets  = $data['assets'] ?? array();
		$zip_url = $this->find_zip_asset( $assets );

		// Fall back to GitHub's auto-generated zipball
		if ( ! $zip_url ) {
			$zip_url = $data['zipball_url'] ?? '';
		}

		if ( empty( $zip_url ) ) {
			set_transient( $this->cache_key, '', $this->cache_ttl );
			return null;
		}

		$release = array(
			'version'       => $version,
			'html_url'      => $data['html_url'] ?? '',
			'zip_url'       => $zip_url,
			'checksum_url'  => $this->find_checksum_asset( $assets, $zip_url ),
			'signature_url' => $this->find_checksum_asset( $assets, $zip_url, '.sig' ),
			'body'          => $data['body'] ?? '',
		);

		set_transient( $this->cache_key, $release, $this->cache_ttl );

		return $release;
	}

	/**
	 * Find the theme zip in release assets
	 *
	 * Looks for a .zip file matching the configured asset name,
	 * or falls back to any .zip asset.
	 *
	 * @param array<array<string, mixed>> $assets GitHub release assets.
	 * @return string|null Download URL or null.
	 */
	protected function find_zip_asset( array $assets ): ?string {
		if ( empty( $assets ) ) {
			return null;
		}

		// If a specific asset name was configured, look for it
		if ( ! empty( $this->zip_asset_name ) ) {
			foreach ( $assets as $asset ) {
				if ( $asset['name'] === $this->zip_asset_name ) {
					return $asset['url'] ?? null;
				}
			}
		}

		// Fall back to any .zip asset
		foreach ( $assets as $asset ) {
			if ( str_ends_with( $asset['name'] ?? '', '.zip' ) ) {
				return $asset['url'] ?? null;
			}
		}

		return null;
	}

	/**
	 * Find the `<zip name><suffix>` asset published next to the release zip
	 *
	 * @param array<array<string, mixed>> $assets  GitHub release assets.
	 * @param string                      $zip_url URL of the zip asset that was picked.
	 * @param string                      $suffix  `.sha256` for the checksum, `.sig` for the signature.
	 * @return string Asset URL, or '' when there is none.
	 */
	protected function find_checksum_asset( array $assets, string $zip_url, string $suffix = '.sha256' ): string {
		foreach ( $assets as $asset ) {
			if ( ( $asset['url'] ?? null ) === $zip_url && ! empty( $asset['name'] ) ) {
				$checksum_name = $asset['name'] . $suffix;
				foreach ( $assets as $candidate ) {
					if ( ( $candidate['name'] ?? '' ) === $checksum_name ) {
						return (string) ( $candidate['url'] ?? '' );
					}
				}
			}
		}

		return '';
	}
}
