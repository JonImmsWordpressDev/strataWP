<?php
/**
 * Bake plan seed.
 *
 * Run inside wp-env: `wp eval-file wp-content/stratawp-bake/seed.php`.
 * Builds Site Editor data for the `basic-theme` theme so `stratawp bake:plan`
 * has drift to report: a changed copy of the `index` template, a custom
 * `landing` template with no file, a `header` part that references a
 * navigation menu, and a Global Styles record that adds a palette colour.
 * Idempotent: earlier posts with the same slugs are deleted first.
 *
 * @package StrataWP
 */

$stratawp_bake_theme = 'basic-theme';

// Template content shared with assert-bake.mjs. {HOME} becomes this site's home URL.
$stratawp_bake_shared = json_decode( (string) file_get_contents( __DIR__ . '/seed-content.json' ), true );
if ( ! is_array( $stratawp_bake_shared ) ) {
	WP_CLI::error( 'Bake seed: seed-content.json is missing or not valid JSON.' );
}
$stratawp_bake_home = untrailingslashit( home_url() );

$stratawp_bake_posts = array(
	array(
		'type'    => 'wp_navigation',
		'name'    => 'bake-test-menu',
		'title'   => 'Bake test menu',
		'content' => '<!-- wp:navigation-link {"label":"Home","type":"custom","id":42,"url":"https://example.com/","kind":"custom"} /-->',
	),
	array(
		'type'    => 'wp_template',
		'name'    => 'index',
		'title'   => 'Index',
		'content' => str_replace( '{HOME}', $stratawp_bake_home, $stratawp_bake_shared['index'] ),
		'terms'   => array( 'wp_theme' => $stratawp_bake_theme ),
	),
	array(
		'type'    => 'wp_template',
		'name'    => 'landing',
		'title'   => 'Landing',
		'content' => str_replace( '{HOME}', $stratawp_bake_home, $stratawp_bake_shared['landing'] ),
		'terms'   => array( 'wp_theme' => $stratawp_bake_theme ),
	),
	array(
		'type'    => 'wp_global_styles',
		'name'    => 'wp-global-styles-' . $stratawp_bake_theme,
		'title'   => 'Custom Styles',
		'content' => '{"version":3,"isGlobalStylesUserThemeJSON":true,"settings":{"color":{"palette":{"theme":[{"slug":"bake-test","color":"#123456","name":"Bake test"}]}}}}',
		'terms'   => array( 'wp_theme' => $stratawp_bake_theme ),
	),
);

// Earlier runs: remove this seed's own posts, in any status. Templates and
// parts are matched by slug AND the basic-theme term, so another theme's
// `index` or `header` is never touched. The navigation post and the Global
// Styles record are matched by the exact slug this seed uses.
$stratawp_bake_theme_tax = array(
	array(
		'taxonomy' => 'wp_theme',
		'field'    => 'name',
		'terms'    => $stratawp_bake_theme,
	),
);
$stratawp_bake_cleanup = array();
foreach ( $stratawp_bake_posts as $stratawp_bake_spec ) {
	$stratawp_bake_cleanup[] = array( $stratawp_bake_spec['type'], $stratawp_bake_spec['name'] );
}
$stratawp_bake_cleanup[] = array( 'wp_template_part', 'header' );
foreach ( $stratawp_bake_cleanup as $stratawp_bake_target ) {
	$stratawp_bake_query = array(
		'post_type'      => $stratawp_bake_target[0],
		'name'           => $stratawp_bake_target[1],
		'post_status'    => 'any',
		'posts_per_page' => -1,
		'fields'         => 'ids',
		'no_found_rows'  => true,
	);
	if ( 'wp_navigation' !== $stratawp_bake_target[0] ) {
		$stratawp_bake_query['tax_query'] = $stratawp_bake_theme_tax; // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query
	}
	foreach ( get_posts( $stratawp_bake_query ) as $stratawp_bake_old_id ) {
		wp_delete_post( $stratawp_bake_old_id, true );
	}
}

$stratawp_bake_nav_id = 0;
foreach ( $stratawp_bake_posts as $stratawp_bake_spec ) {
	$stratawp_bake_id = wp_insert_post(
		wp_slash(
			array(
				'post_type'    => $stratawp_bake_spec['type'],
				'post_name'    => $stratawp_bake_spec['name'],
				'post_title'   => $stratawp_bake_spec['title'],
				'post_content' => $stratawp_bake_spec['content'],
				'post_status'  => 'publish',
			)
		),
		true
	);
	if ( is_wp_error( $stratawp_bake_id ) ) {
		WP_CLI::error( 'Bake seed: ' . $stratawp_bake_id->get_error_message() );
	}
	if ( 'wp_navigation' === $stratawp_bake_spec['type'] ) {
		$stratawp_bake_nav_id = $stratawp_bake_id;
	}
	foreach ( $stratawp_bake_spec['terms'] ?? array() as $stratawp_bake_taxonomy => $stratawp_bake_term ) {
		wp_set_object_terms( $stratawp_bake_id, $stratawp_bake_term, $stratawp_bake_taxonomy );
	}
}

// The header part copy references the navigation menu by id.
$stratawp_bake_part_id = wp_insert_post(
	wp_slash(
		array(
			'post_type'    => 'wp_template_part',
			'post_name'    => 'header',
			'post_title'   => 'Header',
			'post_content' => '<!-- wp:navigation {"ref":' . (int) $stratawp_bake_nav_id . '} /-->',
			'post_status'  => 'publish',
		)
	),
	true
);
if ( is_wp_error( $stratawp_bake_part_id ) ) {
	WP_CLI::error( 'Bake seed: ' . $stratawp_bake_part_id->get_error_message() );
}
wp_set_object_terms( $stratawp_bake_part_id, $stratawp_bake_theme, 'wp_theme' );
wp_set_object_terms( $stratawp_bake_part_id, 'header', 'wp_template_part_area' );

WP_CLI::success( 'Bake seed done (navigation ' . (int) $stratawp_bake_nav_id . ', header part ' . (int) $stratawp_bake_part_id . ').' );
