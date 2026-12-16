<?php
/**
 * Bake plan seed.
 *
 * Run inside wp-env: `wp eval-file wp-content/stratawp-bake/seed.php`.
 * Builds Site Editor data for the `basic-theme` theme so `stratawp bake:plan`
 * has drift to report: a changed copy of the `index` template, a custom
 * `landing` template with no file, a `header` part that references a
 * navigation menu, a `sidebar` part with an uploads image, a Global Styles record (one changed theme palette colour,
 * a custom colour, a typography font family from the Font Library), a
 * Font Library family with one face and its font file, and a synced pattern
 * (`wp_block`) that the `landing` template uses by ref.
 * Idempotent: earlier posts and the font file with the same slugs are deleted first.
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


// Font Library family and Global Styles record. The record's `theme` origin palette
// is the theme's own palette from theme.json with one colour changed (a record's theme
// origin list replaces the file's list whole), `custom` adds a colour, and the font is
// the one the Font Library holds, with its face src under the site's font folder.
$stratawp_bake_font     = $stratawp_bake_shared['font'];
$stratawp_bake_font_dir = wp_get_font_dir();
$stratawp_bake_font_url = rtrim( $stratawp_bake_font_dir['url'], '/' ) . '/' . $stratawp_bake_font['file'];
$stratawp_bake_font_bytes = base64_decode( $stratawp_bake_font['base64'], true );
if ( false === $stratawp_bake_font_bytes ) {
	WP_CLI::error( 'Bake seed: the font bytes in seed-content.json are not valid base64.' );
}

$stratawp_bake_theme_json = json_decode( (string) file_get_contents( wp_get_theme( $stratawp_bake_theme )->get_stylesheet_directory() . '/theme.json' ), true );
$stratawp_bake_palette    = $stratawp_bake_theme_json['settings']['color']['palette'] ?? null;
if ( ! is_array( $stratawp_bake_palette ) || array() === $stratawp_bake_palette ) {
	WP_CLI::error( 'Bake seed: the theme has no settings.color.palette in theme.json.' );
}
$stratawp_bake_changed = false;
foreach ( $stratawp_bake_palette as $stratawp_bake_key => $stratawp_bake_entry ) {
	if ( ( $stratawp_bake_entry['slug'] ?? '' ) === $stratawp_bake_shared['paletteChange']['slug'] ) {
		$stratawp_bake_palette[ $stratawp_bake_key ]['color'] = $stratawp_bake_shared['paletteChange']['color'];
		$stratawp_bake_changed                                 = true;
	}
}
if ( ! $stratawp_bake_changed ) {
	WP_CLI::error( 'Bake seed: the palette slug to change is not in the theme.' );
}

$stratawp_bake_styles_json = wp_json_encode(
	array(
		'version'                      => 3,
		'isGlobalStylesUserThemeJSON'  => true,
		'settings'                     => array(
			'color'      => array(
				'palette' => array(
					'theme'  => array_values( $stratawp_bake_palette ),
					'custom' => array( $stratawp_bake_shared['customColor'] ),
				),
			),
			'typography' => array(
				'fontFamilies' => array(
					'custom' => array(
						array(
							'slug'       => $stratawp_bake_font['slug'],
							'name'       => $stratawp_bake_font['name'],
							'fontFamily' => $stratawp_bake_font['fontFamily'],
							'fontFace'   => array(
								array(
									'fontFamily' => $stratawp_bake_font['fontFamily'],
									'fontWeight' => '400',
									'fontStyle'  => 'normal',
									'src'        => array( $stratawp_bake_font_url ),
								),
							),
						),
					),
				),
			),
		),
		'styles'                       => array(
			'typography' => array(
				'fontFamily' => 'var:preset|font-family|' . $stratawp_bake_font['slug'],
			),
		),
	)
);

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
		'content' => $stratawp_bake_styles_json,
		'terms'   => array( 'wp_theme' => $stratawp_bake_theme ),
	),
);

// Earlier runs: remove this seed's own posts, in any status. Templates and
// parts are matched by slug AND the basic-theme term, so another theme's
// `index` or `header` is never touched. The navigation post and the Global
// Styles record are matched by the exact slug this seed uses.
$stratawp_bake_cleanup = array();
foreach ( $stratawp_bake_posts as $stratawp_bake_spec ) {
	$stratawp_bake_cleanup[] = array( $stratawp_bake_spec['type'], $stratawp_bake_spec['name'] );
}
$stratawp_bake_cleanup[] = array( 'wp_template_part', 'header' );
$stratawp_bake_cleanup[] = array( 'wp_template_part', 'sidebar' );
$stratawp_bake_cleanup[] = array( 'wp_block', $stratawp_bake_shared['pattern']['slug'] );
foreach ( $stratawp_bake_cleanup as $stratawp_bake_target ) {
	// Not `name` + `tax_query`: passing `name` makes WP_Query singular and drops the tax_query.
	// Query by type and status, then match the slug (a trashed post keeps `__trashed` on it)
	// and the theme term here.
	foreach ( get_posts(
		array(
			'post_type'      => $stratawp_bake_target[0],
			'post_status'    => 'any',
			'posts_per_page' => -1,
			'no_found_rows'  => true,
		)
	) as $stratawp_bake_old ) {
		if ( ! in_array( $stratawp_bake_old->post_name, array( $stratawp_bake_target[1], $stratawp_bake_target[1] . '__trashed' ), true ) ) {
			continue;
		}
		// Navigation posts and synced patterns have no theme term.
		if ( ! in_array( $stratawp_bake_target[0], array( 'wp_navigation', 'wp_block' ), true )
			&& ! in_array( $stratawp_bake_theme, wp_get_object_terms( $stratawp_bake_old->ID, 'wp_theme', array( 'fields' => 'names' ) ), true ) ) {
			continue;
		}
		wp_delete_post( $stratawp_bake_old->ID, true );
	}
}

// Earlier runs' Font Library family, its faces and its font file.
foreach ( get_posts(
	array(
		'post_type'      => 'wp_font_family',
		'name'           => $stratawp_bake_font['slug'],
		'post_status'    => 'any',
		'posts_per_page' => -1,
		'fields'         => 'ids',
		'no_found_rows'  => true,
	)
) as $stratawp_bake_old_family ) {
	foreach ( get_posts(
		array(
			'post_type'      => 'wp_font_face',
			'post_parent'    => $stratawp_bake_old_family,
			'post_status'    => 'any',
			'posts_per_page' => -1,
			'fields'         => 'ids',
			'no_found_rows'  => true,
		)
	) as $stratawp_bake_old_face ) {
		wp_delete_post( $stratawp_bake_old_face, true );
	}
	wp_delete_post( $stratawp_bake_old_family, true );
}
if ( file_exists( $stratawp_bake_font_dir['path'] . '/' . $stratawp_bake_font['file'] ) ) {
	unlink( $stratawp_bake_font_dir['path'] . '/' . $stratawp_bake_font['file'] );
}

// The synced pattern (no wp_pattern_sync_status meta: synced), then its ref at the end of the
// landing template.
$stratawp_bake_pattern_id = wp_insert_post(
	wp_slash(
		array(
			'post_type'    => 'wp_block',
			'post_name'    => $stratawp_bake_shared['pattern']['slug'],
			'post_title'   => $stratawp_bake_shared['pattern']['title'],
			'post_content' => $stratawp_bake_shared['pattern']['content'],
			'post_status'  => 'publish',
		)
	),
	true
);
if ( is_wp_error( $stratawp_bake_pattern_id ) ) {
	WP_CLI::error( 'Bake seed: ' . $stratawp_bake_pattern_id->get_error_message() );
}
foreach ( $stratawp_bake_posts as $stratawp_bake_key => $stratawp_bake_spec ) {
	if ( 'landing' === $stratawp_bake_spec['name'] ) {
		$stratawp_bake_posts[ $stratawp_bake_key ]['content'] .= "\n" . '<!-- wp:block {"ref":' . (int) $stratawp_bake_pattern_id . '} /-->';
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

// A sidebar part whose image points into the uploads folder: bake flags the URL and never
// rewrites it, so the flag stays open after the database copy is cleared.
$stratawp_bake_sidebar_id = wp_insert_post(
	wp_slash(
		array(
			'post_type'    => 'wp_template_part',
			'post_name'    => 'sidebar',
			'post_title'   => 'Sidebar',
			'post_content' => $stratawp_bake_shared['sidebar'],
			'post_status'  => 'publish',
		)
	),
	true
);
if ( is_wp_error( $stratawp_bake_sidebar_id ) ) {
	WP_CLI::error( 'Bake seed: ' . $stratawp_bake_sidebar_id->get_error_message() );
}
wp_set_object_terms( $stratawp_bake_sidebar_id, $stratawp_bake_theme, 'wp_theme' );
wp_set_object_terms( $stratawp_bake_sidebar_id, 'uncategorized', 'wp_template_part_area' );

// The Font Library family (its settings are the post content), one face, and the font file.
if ( ! wp_mkdir_p( $stratawp_bake_font_dir['path'] ) || false === file_put_contents( $stratawp_bake_font_dir['path'] . '/' . $stratawp_bake_font['file'], $stratawp_bake_font_bytes ) ) {
	WP_CLI::error( 'Bake seed: could not write the font file into ' . $stratawp_bake_font_dir['path'] );
}
$stratawp_bake_family_id = wp_insert_post(
	wp_slash(
		array(
			'post_type'    => 'wp_font_family',
			'post_name'    => $stratawp_bake_font['slug'],
			'post_title'   => $stratawp_bake_font['name'],
			'post_content' => wp_json_encode(
				array(
					'name'       => $stratawp_bake_font['name'],
					'slug'       => $stratawp_bake_font['slug'],
					'fontFamily' => $stratawp_bake_font['fontFamily'],
				)
			),
			'post_status'  => 'publish',
		)
	),
	true
);
if ( is_wp_error( $stratawp_bake_family_id ) ) {
	WP_CLI::error( 'Bake seed: ' . $stratawp_bake_family_id->get_error_message() );
}
$stratawp_bake_face_id = wp_insert_post(
	wp_slash(
		array(
			'post_type'    => 'wp_font_face',
			'post_parent'  => $stratawp_bake_family_id,
			'post_name'    => $stratawp_bake_font['slug'] . '-400-normal',
			'post_title'   => $stratawp_bake_font['name'] . ' 400 normal',
			'post_content' => wp_json_encode(
				array(
					'fontFamily' => $stratawp_bake_font['fontFamily'],
					'fontWeight' => '400',
					'fontStyle'  => 'normal',
					'src'        => $stratawp_bake_font_url,
				)
			),
			'post_status'  => 'publish',
		)
	),
	true
);
if ( is_wp_error( $stratawp_bake_face_id ) ) {
	WP_CLI::error( 'Bake seed: ' . $stratawp_bake_face_id->get_error_message() );
}

WP_CLI::success( 'Bake seed done (navigation ' . (int) $stratawp_bake_nav_id . ', header part ' . (int) $stratawp_bake_part_id . ', synced pattern ' . (int) $stratawp_bake_pattern_id . ').' );
