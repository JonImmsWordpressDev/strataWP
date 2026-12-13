<?php
/**
 * Editor parity seed.
 *
 * Run inside wp-env: `wp eval-file wp-content/stratawp-parity/seed.php`.
 * Turns off the editor guides for `admin`, renders every pattern of the
 * active theme into its own published page (idempotent: pages are found by
 * slug and updated), opens comments on the comments pattern's page and gives
 * it one approved comment (added once), then prints the seeded pages as JSON
 * between PARITY_JSON_BEGIN and PARITY_JSON_END for the parity spec to read.
 *
 * @package StrataWP
 */

$stratawp_parity_admin = get_user_by( 'login', 'admin' );
if ( ! $stratawp_parity_admin ) {
	WP_CLI::error( 'Parity seed: user "admin" not found.' );
}

// Editor guides and the pattern chooser would cover the canvas.
$stratawp_parity_meta_key    = $GLOBALS['wpdb']->get_blog_prefix() . 'persisted_preferences';
$stratawp_parity_preferences = get_user_meta( $stratawp_parity_admin->ID, $stratawp_parity_meta_key, true );
if ( ! is_array( $stratawp_parity_preferences ) ) {
	$stratawp_parity_preferences = array();
}
$stratawp_parity_overrides = array(
	'core/edit-post' => array( 'welcomeGuide' => false ),
	'core/edit-site' => array(
		'welcomeGuide'         => false,
		'welcomeGuideStyles'   => false,
		'welcomeGuidePage'     => false,
		'welcomeGuideTemplate' => false,
	),
	'core'           => array( 'enableChoosePatternModal' => false ),
);
foreach ( $stratawp_parity_overrides as $stratawp_parity_scope => $stratawp_parity_values ) {
	$stratawp_parity_current                                = $stratawp_parity_preferences[ $stratawp_parity_scope ] ?? array();
	$stratawp_parity_preferences[ $stratawp_parity_scope ] = array_merge(
		is_array( $stratawp_parity_current ) ? $stratawp_parity_current : array(),
		$stratawp_parity_values
	);
}
$stratawp_parity_preferences['_modified'] = gmdate( 'c' );
update_user_meta( $stratawp_parity_admin->ID, $stratawp_parity_meta_key, $stratawp_parity_preferences );

// Keep SVG, iframes and other markup that post-content filtering would strip.
kses_remove_filters();

/**
 * Renders a pattern file as WordPress does when it registers the pattern.
 * A function scope keeps the pattern's variables out of this script.
 *
 * @param string $file Absolute path to the pattern file.
 * @return string The rendered block markup.
 */
$stratawp_parity_render = static function ( string $file ): string {
	ob_start();
	include $file;
	return (string) ob_get_clean();
};

$stratawp_parity_dir   = get_stylesheet_directory() . '/patterns';
$stratawp_parity_files = array();
if ( is_dir( $stratawp_parity_dir ) ) {
	$stratawp_parity_iterator = new RecursiveIteratorIterator(
		new RecursiveDirectoryIterator( $stratawp_parity_dir, FilesystemIterator::SKIP_DOTS )
	);
	foreach ( $stratawp_parity_iterator as $stratawp_parity_file ) {
		if ( $stratawp_parity_file->isFile() && 'php' === $stratawp_parity_file->getExtension() ) {
			$stratawp_parity_files[] = $stratawp_parity_file->getPathname();
		}
	}
}
sort( $stratawp_parity_files );

// The Comments block renders nothing on the front end when comments are
// closed and the post has none, while the editor shows placeholder comments.
// Opening comments on this page and adding one comment gives both sides a
// comment, title and form to compare.
$stratawp_parity_comments_slug = 'parity-comments';
$stratawp_parity_comment       = array(
	'comment_author'       => 'Parity Reviewer',
	'comment_author_email' => 'parity-reviewer@example.com',
	'comment_author_url'   => '',
	'comment_content'      => 'A seeded comment so the front end renders the comments section.',
	'comment_type'         => 'comment',
	'comment_approved'     => 1,
	'user_id'              => 0,
);

$stratawp_parity_pages = array();
foreach ( $stratawp_parity_files as $stratawp_parity_path ) {
	$stratawp_parity_relative = ltrim( str_replace( '\\', '/', substr( $stratawp_parity_path, strlen( $stratawp_parity_dir ) ) ), '/' );
	$stratawp_parity_slug     = 'parity-' . sanitize_title( str_replace( '/', '-', substr( $stratawp_parity_relative, 0, -strlen( '.php' ) ) ) );

	$stratawp_parity_post = array(
		'post_type'    => 'page',
		'post_status'  => 'publish',
		'post_name'    => $stratawp_parity_slug,
		'post_title'   => 'Parity: ' . $stratawp_parity_relative,
		'post_content' => $stratawp_parity_render( $stratawp_parity_path ),
		'post_author'  => $stratawp_parity_admin->ID,
	);
	if ( $stratawp_parity_comments_slug === $stratawp_parity_slug ) {
		$stratawp_parity_post['comment_status'] = 'open';
	}

	$stratawp_parity_existing = get_page_by_path( $stratawp_parity_slug, OBJECT, 'page' );
	if ( $stratawp_parity_existing ) {
		$stratawp_parity_post['ID'] = $stratawp_parity_existing->ID;
		$stratawp_parity_id         = wp_update_post( wp_slash( $stratawp_parity_post ), true );
	} else {
		$stratawp_parity_id = wp_insert_post( wp_slash( $stratawp_parity_post ), true );
	}
	if ( is_wp_error( $stratawp_parity_id ) ) {
		WP_CLI::error( "Parity seed: {$stratawp_parity_relative}: " . $stratawp_parity_id->get_error_message() );
	}

	if ( $stratawp_parity_comments_slug === $stratawp_parity_slug ) {
		// Idempotent: add the comment only when this page has none from the seed.
		$stratawp_parity_seeded_comments = get_comments(
			array(
				'post_id'      => $stratawp_parity_id,
				'author_email' => $stratawp_parity_comment['comment_author_email'],
				'status'       => 'all',
				'count'        => true,
			)
		);
		if ( 0 === (int) $stratawp_parity_seeded_comments ) {
			$stratawp_parity_comment_id = wp_insert_comment(
				array_merge( $stratawp_parity_comment, array( 'comment_post_ID' => $stratawp_parity_id ) )
			);
			if ( ! $stratawp_parity_comment_id ) {
				WP_CLI::error( "Parity seed: {$stratawp_parity_relative}: could not insert the comment." );
			}
		}
	}

	$stratawp_parity_pages[] = array(
		'slug'    => $stratawp_parity_slug,
		'id'      => (int) $stratawp_parity_id,
		'url'     => get_permalink( $stratawp_parity_id ),
		'pattern' => $stratawp_parity_relative,
	);
}

// The template that renders `/` on a site showing latest posts.
$stratawp_parity_templates = get_stylesheet_directory() . '/templates/';
if ( file_exists( $stratawp_parity_templates . 'front-page.html' ) ) {
	$stratawp_parity_front = 'front-page';
} elseif ( file_exists( $stratawp_parity_templates . 'home.html' ) ) {
	$stratawp_parity_front = 'home';
} else {
	$stratawp_parity_front = 'index';
}

echo "PARITY_JSON_BEGIN\n";
echo wp_json_encode(
	array(
		'stylesheet'    => get_stylesheet(),
		'frontTemplate' => $stratawp_parity_front,
		'pages'         => $stratawp_parity_pages,
	)
) . "\n";
echo "PARITY_JSON_END\n";
