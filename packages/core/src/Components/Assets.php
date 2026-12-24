<?php
/**
 * Assets Component
 *
 * @package StrataWP
 */

namespace StrataWP\Components;

use StrataWP\AssetVersion;
use StrataWP\ComponentInterface;

/**
 * Asset management for Vite-built assets and web fonts
 *
 * @phpstan-type ManifestEntry array{file: string, css?: list<string>, imports?: list<string>, dependencies?: list<string>}
 */
class Assets implements ComponentInterface {
	/**
	 * Vite manifest
	 *
	 * @var array<string, ManifestEntry>|null
	 */
	protected ?array $manifest = null;

	/**
	 * Google Fonts to load
	 *
	 * @var array<string>
	 */
	protected array $google_fonts = array();

	/**
	 * Dev-server URL read from dist/hot, cached per request (false: not read yet)
	 *
	 * @var string|null|false
	 */
	protected $dev_server_url = false;

	/**
	 * {@inheritdoc}
	 */
	public function get_slug(): string {
		return 'assets';
	}

	/**
	 * {@inheritdoc}
	 */
	public function initialize(): void {
		$this->add_font_preconnect();
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue_assets' ) );
		add_action( 'wp_enqueue_scripts', array( $this, 'enqueue_fonts' ) );
		add_action( 'enqueue_block_editor_assets', array( $this, 'enqueue_editor_script' ) );
		add_action( 'after_setup_theme', array( $this, 'register_editor_styles' ) );
	}

	/**
	 * Register built editor CSS inside the block editor canvas
	 *
	 * With apiVersion 3 blocks the editor canvas is iframed, so page-level
	 * wp-admin stylesheets never reach it and the editor CSS is not enqueued
	 * there. Paths registered via add_editor_style() are injected into the
	 * canvas by WordPress, which leaves selectors already containing
	 * .editor-styles-wrapper untransformed. Setup declares the required
	 * 'editor-styles' theme support.
	 */
	public function register_editor_styles(): void {
		$manifest = $this->get_manifest();

		if ( ! $manifest ) {
			return;
		}

		// Standalone CSS entry, for themes that list src/css/editor.css as a Vite input.
		if ( isset( $manifest['src/css/editor.css']['file'] ) ) {
			add_editor_style( 'dist/' . $manifest['src/css/editor.css']['file'] );
		}

		// The scaffolded vite.config defines editor as a JS entry; its
		// compiled CSS lands in the entry's `css` array.
		if ( ! empty( $manifest['src/js/editor.ts']['css'] ) ) {
			foreach ( $manifest['src/js/editor.ts']['css'] as $css_file ) {
				add_editor_style( 'dist/' . $css_file );
			}
		}
	}

	/**
	 * Enqueue front-end assets
	 *
	 * While the Vite dev server runs (see dev_server_url()), the theme's
	 * main entry and the Vite client load from the dev server instead, and
	 * no built entry script or CSS is enqueued, so stale built CSS never
	 * loads next to the CSS Vite serves.
	 */
	public function enqueue_assets(): void {
		$dev_server = $this->dev_server_url();

		if ( null !== $dev_server ) {
			wp_enqueue_script_module( 'stratawp-vite-client', $dev_server . '/@vite/client', array(), null );
			wp_enqueue_script_module(
				'stratawp-main',
				$dev_server . '/src/js/main.ts',
				array( array( 'id' => 'stratawp-vite-client' ) ),
				null
			);
			return;
		}

		$manifest = $this->get_manifest();

		if ( ! $manifest ) {
			return;
		}

		// Enqueue main theme script
		if ( isset( $manifest['src/js/main.ts'] ) ) {
			$this->enqueue_module_from_manifest( 'stratawp-main', 'src/js/main.ts' );
		}

		// Enqueue main theme styles
		if ( isset( $manifest['src/css/main.css'] ) ) {
			$this->enqueue_from_manifest( 'stratawp-styles', 'src/css/main.css', 'style' );
		}
	}

	/**
	 * URL of the running Vite dev server, or null when it is not running
	 *
	 * The StrataWP Vite plugin writes the URL the browser should use to
	 * dist/hot while `vite` serves, and deletes the file when it stops. Only
	 * a `local` environment (WP_ENVIRONMENT_TYPE) reads it, so a hot file
	 * deployed by mistake is ignored. No HTTP request is made.
	 *
	 * @return string|null Dev-server URL without a trailing slash.
	 */
	public function dev_server_url(): ?string {
		if ( false !== $this->dev_server_url ) {
			return $this->dev_server_url;
		}

		$this->dev_server_url = null;

		if ( 'local' !== wp_get_environment_type() ) {
			return null;
		}

		$hot_file = get_template_directory() . '/dist/hot';

		if ( ! is_file( $hot_file ) || ! is_readable( $hot_file ) ) {
			return null;
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- reads the theme's local hot file, not a URL.
		$contents = file_get_contents( $hot_file );
		$url      = rtrim( trim( (string) $contents ), '/' );

		if ( ! preg_match( '#^https?://[^\s/]+#i', $url ) ) {
			return null;
		}

		$this->dev_server_url = $url;

		return $url;
	}

	/**
	 * Enqueue the theme's compiled editor script
	 *
	 * Loads dist/editor/editor.js with the dependencies and version from the
	 * WordPress asset file built next to it. Skipped when the theme has not
	 * been built.
	 */
	public function enqueue_editor_script(): void {
		$asset_file = get_template_directory() . '/dist/editor/editor.asset.php';

		if ( ! file_exists( $asset_file ) ) {
			return;
		}

		$asset = include $asset_file;

		if ( ! is_array( $asset ) ) {
			return;
		}

		wp_enqueue_script(
			'stratawp-editor-script',
			get_template_directory_uri() . '/dist/editor/editor.js',
			$asset['dependencies'] ?? array(),
			$asset['version'] ?? false,
			true
		);
	}

	/**
	 * Enqueue asset from manifest
	 *
	 * @param string $handle Asset handle.
	 * @param string $src    Source path in manifest.
	 * @param string $type   Asset type (script|style).
	 */
	protected function enqueue_from_manifest( string $handle, string $src, string $type = 'script' ): void {
		$manifest = $this->get_manifest();

		if ( ! isset( $manifest[ $src ] ) ) {
			return;
		}

		$entry   = $manifest[ $src ];
		$url     = get_template_directory_uri() . '/dist/' . $entry['file'];
		$version = $this->entry_version( $entry );

		// Get WordPress dependencies
		$deps = $entry['dependencies'] ?? array();

		if ( 'script' === $type ) {
			wp_enqueue_script( $handle, $url, $deps, $version, true );
			wp_script_add_data( $handle, 'precache', true );
		} else {
			wp_enqueue_style( $handle, $url, $deps, $version );
			// 'precache' is a PWA service-worker convention, not in core stubs.
			// @phpstan-ignore-next-line
			wp_style_add_data( $handle, 'precache', true );
		}

		// Vite splits an entry's CSS into the entry's `css` array; enqueue it
		// so the compiled stylesheet actually loads (it is not a separate
		// manifest key).
		$this->enqueue_entry_css( $handle, $entry );
	}

	/**
	 * Enqueue a script entry from the manifest as a script module
	 *
	 * Vite builds entries as ES modules: once an entry imports a package or
	 * uses import(), the built file has import statements and only runs as
	 * type="module". Each chunk in the entry's `imports` is registered as a
	 * module dependency, so WordPress prints modulepreload links for it.
	 * Dynamic imports are loaded at runtime by Vite's own preload helper.
	 *
	 * Entries and chunks get no ?ver: the built files import each other by
	 * relative URL without a query string, so a versioned URL is a second
	 * module that the browser fetches (and could run) again, and the
	 * modulepreload is wasted. Vite already hashes their file names.
	 *
	 * @param string $id  Script module ID.
	 * @param string $src Source path in manifest.
	 */
	protected function enqueue_module_from_manifest( string $id, string $src ): void {
		$manifest = $this->get_manifest();

		if ( ! isset( $manifest[ $src ] ) ) {
			return;
		}

		$entry = $manifest[ $src ];

		// Vite writes a 1-byte file for an entry that only imports styles: nothing to load.
		$path = get_template_directory() . '/dist/' . $entry['file'];
		if ( empty( $entry['imports'] ) && is_readable( $path ) && filesize( $path ) <= 1 ) {
			$this->enqueue_entry_css( $id, $entry );
			return;
		}

		$url = get_template_directory_uri() . '/dist/' . $entry['file'];

		$seen = array();
		$deps = $this->register_module_imports( $entry, $seen );

		wp_enqueue_script_module( $id, $url, $deps, null );

		$this->enqueue_entry_css( $id, $entry );
	}

	/**
	 * Register the chunks a manifest entry imports as script modules
	 *
	 * Chunks are registered depth first, so a chunk's own imports exist
	 * before it. Each chunk is registered once, even when imported by
	 * several chunks or in a cycle. Vite lists CSS imported by a shared
	 * chunk (an npm package's stylesheet, say) on that chunk, not on the
	 * entry, so it is enqueued here.
	 *
	 * @param array               $entry Manifest entry.
	 * @param array<string, true> $seen  Manifest keys already registered (by reference).
	 * @return array<int, array{id: string}> The entry's direct imports, as module dependencies.
	 *
	 * @phpstan-param ManifestEntry $entry
	 */
	protected function register_module_imports( array $entry, array &$seen ): array {
		$manifest = $this->get_manifest();
		$ids      = array();

		foreach ( $entry['imports'] ?? array() as $key ) {
			if ( ! isset( $manifest[ $key ]['file'] ) ) {
				continue;
			}

			$chunk = $manifest[ $key ];
			$id    = 'stratawp-chunk-' . $chunk['file'];
			$ids[] = array( 'id' => $id );

			if ( isset( $seen[ $key ] ) ) {
				continue;
			}
			$seen[ $key ] = true;

			$chunk_deps = $this->register_module_imports( $chunk, $seen );

			wp_register_script_module(
				$id,
				get_template_directory_uri() . '/dist/' . $chunk['file'],
				$chunk_deps,
				null
			);

			$this->enqueue_entry_css( $id, $chunk );
		}

		return $ids;
	}

	/**
	 * Enqueue every stylesheet in a manifest entry's `css` array
	 *
	 * Each file is versioned by its own contents, so an unchanged stylesheet
	 * keeps its URL across builds.
	 *
	 * @param string $handle Base handle; each file gets an index suffix.
	 * @param array  $entry  Manifest entry.
	 *
	 * @phpstan-param ManifestEntry $entry
	 */
	protected function enqueue_entry_css( string $handle, array $entry ): void {
		if ( empty( $entry['css'] ) ) {
			return;
		}

		foreach ( $entry['css'] as $index => $css_file ) {
			$css_url = get_template_directory_uri() . '/dist/' . $css_file;
			$version = AssetVersion::of( get_template_directory() . '/dist/' . $css_file );
			wp_enqueue_style( $handle . '-' . $index, $css_url, array(), $version );
			// 'precache' is a PWA service-worker convention, not in core stubs.
			// @phpstan-ignore-next-line
			wp_style_add_data( $handle . '-' . $index, 'precache', true );
		}
	}

	/**
	 * Version for a manifest entry, from its built file's contents
	 *
	 * @param array $entry Manifest entry.
	 * @return string
	 *
	 * @phpstan-param ManifestEntry $entry
	 */
	protected function entry_version( array $entry ): string {
		return AssetVersion::of( get_template_directory() . '/dist/' . $entry['file'] );
	}

	/**
	 * Get Vite manifest
	 *
	 * @return array<string, ManifestEntry>|null
	 */
	protected function get_manifest(): ?array {
		if ( null !== $this->manifest ) {
			return $this->manifest;
		}

		$manifest_path = get_template_directory() . '/dist/.vite/manifest.json';

		if ( ! file_exists( $manifest_path ) ) {
			return null;
		}

		// phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- reads the theme's local Vite manifest, not a URL.
		$manifest_content = file_get_contents( $manifest_path );
		$manifest         = false !== $manifest_content ? json_decode( $manifest_content, true ) : null;
		$this->manifest   = is_array( $manifest ) ? $manifest : null;

		return $this->manifest;
	}

	/**
	 * Add preconnect hints for Google Fonts via Performance component filter
	 *
	 * The filter runs when Performance prints the hints on `wp_head`, so
	 * fonts added with set_google_fonts() or add_google_font() after
	 * initialize() still get their hints.
	 */
	public function add_font_preconnect(): void {
		add_filter( 'stratawp_preconnect_hints', array( $this, 'add_font_preconnect_hints' ) );
	}

	/**
	 * Add the Google Fonts origins to the preconnect hints when fonts are set.
	 *
	 * @param array<int, mixed> $hints Preconnect hints.
	 * @return array<int, mixed>
	 */
	public function add_font_preconnect_hints( array $hints ): array {
		if ( empty( $this->google_fonts ) ) {
			return $hints;
		}

		$hints[] = 'https://fonts.googleapis.com';
		$hints[] = array(
			'href'        => 'https://fonts.gstatic.com',
			'crossorigin' => true,
		);
		return $hints;
	}

	/**
	 * Enqueue Google Fonts
	 */
	public function enqueue_fonts(): void {
		if ( empty( $this->google_fonts ) ) {
			return;
		}

		$font_url = $this->build_google_fonts_url();

		if ( $font_url ) {
			wp_enqueue_style(
				'stratawp-fonts',
				$font_url,
				array(),
				null // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.MissingVersion
			);
		}
	}

	/**
	 * Build Google Fonts URL
	 *
	 * @return string|false
	 */
	protected function build_google_fonts_url() {
		if ( empty( $this->google_fonts ) ) {
			return false;
		}

		$families = implode( '&family=', $this->google_fonts );

		return add_query_arg(
			array(
				'family'  => $families,
				'display' => 'swap',
			),
			'https://fonts.googleapis.com/css2'
		);
	}

	/**
	 * Set Google Fonts to load
	 *
	 * @param array<string> $fonts Array of font strings (e.g., ['Inter:wght@400;700']).
	 * @return self
	 */
	public function set_google_fonts( array $fonts ): self {
		$this->google_fonts = $fonts;
		return $this;
	}

	/**
	 * Add a Google Font
	 *
	 * @param string $font Font string (e.g., 'Inter:wght@400;700').
	 * @return self
	 */
	public function add_google_font( string $font ): self {
		if ( ! in_array( $font, $this->google_fonts, true ) ) {
			$this->google_fonts[] = $font;
		}
		return $this;
	}
}
