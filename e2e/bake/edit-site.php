<?php
/**
 * Bake clear check: edits the seeded site after the bake, the way an editor would.
 * Run inside wp-env: `wp eval-file wp-content/stratawp-bake/edit-site.php <action>`.
 *
 *   menu         adds a link with an invented label to the seeded navigation menu
 *   index        edits the `index` template of basic-theme again
 *   other-theme  creates a `landing` template and a `header` part for the theme `other-theme`
 *
 * @package StrataWP
 */

$stratawp_edit_action = isset( $args[0] ) ? (string) $args[0] : '';
$stratawp_edit_theme  = 'basic-theme';

/**
 * The only post of a type and slug (for one theme when given), or an error.
 *
 * @param string      $type  Post type.
 * @param string      $name  Post slug.
 * @param string|null $theme Theme term, or null for none.
 * @return int
 */
function stratawp_edit_find( $type, $name, $theme ) {
	$query = array(
		'post_type'      => $type,
		'name'           => $name,
		'post_status'    => 'publish',
		'posts_per_page' => 2,
		'fields'         => 'ids',
		'no_found_rows'  => true,
	);
	if ( null !== $theme ) {
		$query['tax_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query
			array(
				'taxonomy' => 'wp_theme',
				'field'    => 'name',
				'terms'    => $theme,
			),
		);
	}
	$ids = get_posts( $query );
	if ( 1 !== count( $ids ) ) {
		WP_CLI::error( "Expected one published {$type} named {$name}, found " . count( $ids ) . '.' );
	}
	return (int) $ids[0];
}

/**
 * Updates a post's content.
 *
 * @param int    $id      Post ID.
 * @param string $content New content.
 */
function stratawp_edit_content( $id, $content ) {
	$result = wp_update_post(
		wp_slash(
			array(
				'ID'           => $id,
				'post_content' => $content,
			)
		),
		true
	);
	if ( is_wp_error( $result ) ) {
		WP_CLI::error( $result->get_error_message() );
	}
}

if ( 'menu' === $stratawp_edit_action ) {
	$stratawp_edit_id = stratawp_edit_find( 'wp_navigation', 'bake-test-menu', null );
	stratawp_edit_content(
		$stratawp_edit_id,
		'<!-- wp:navigation-link {"label":"Home","type":"custom","id":42,"url":"https://example.com/","kind":"custom"} /-->' .
		'<!-- wp:navigation-link {"label":"Bake Refresh Link","type":"custom","url":"https://example.com/refresh/","kind":"custom"} /-->'
	);
	WP_CLI::success( "Edited navigation menu {$stratawp_edit_id}." );
} elseif ( 'index' === $stratawp_edit_action ) {
	$stratawp_edit_id = stratawp_edit_find( 'wp_template', 'index', $stratawp_edit_theme );
	stratawp_edit_content( $stratawp_edit_id, '<!-- wp:paragraph --><p>Bake test: index edited again after the bake.</p><!-- /wp:paragraph -->' );
	WP_CLI::success( "Edited the index template {$stratawp_edit_id}." );
} elseif ( 'other-theme' === $stratawp_edit_action ) {
	// Another theme's records with the same slugs as ones the clear will trash. A new template or
	// part is first named for the active theme, so it gets its slug (and its theme) in a second step.
	$stratawp_edit_specs = array(
		array( 'wp_template', 'landing', 'Other theme landing' ),
		array( 'wp_template_part', 'header', 'Other theme header' ),
	);
	foreach ( $stratawp_edit_specs as $stratawp_edit_spec ) {
		$stratawp_edit_id = wp_insert_post(
			wp_slash(
				array(
					'post_type'    => $stratawp_edit_spec[0],
					'post_name'    => $stratawp_edit_spec[1],
					'post_title'   => $stratawp_edit_spec[2],
					'post_content' => '<!-- wp:paragraph --><p>' . $stratawp_edit_spec[2] . ': a bake clear must leave this alone.</p><!-- /wp:paragraph -->',
					'post_status'  => 'publish',
				)
			),
			true
		);
		if ( is_wp_error( $stratawp_edit_id ) ) {
			WP_CLI::error( $stratawp_edit_id->get_error_message() );
		}
		wp_set_object_terms( $stratawp_edit_id, 'other-theme', 'wp_theme' );
		$stratawp_edit_result = wp_update_post(
			wp_slash(
				array(
					'ID'        => $stratawp_edit_id,
					'post_name' => $stratawp_edit_spec[1],
				)
			),
			true
		);
		if ( is_wp_error( $stratawp_edit_result ) ) {
			WP_CLI::error( $stratawp_edit_result->get_error_message() );
		}
		if ( get_post( $stratawp_edit_id )->post_name !== $stratawp_edit_spec[1] ) {
			WP_CLI::error( 'The other-theme post did not keep the slug ' . $stratawp_edit_spec[1] . '.' );
		}
		WP_CLI::log( "Created {$stratawp_edit_spec[0]} {$stratawp_edit_spec[1]} ({$stratawp_edit_id}) for other-theme." );
	}
	WP_CLI::success( 'Other-theme records created.' );
} else {
	WP_CLI::error( 'Unknown action "' . $stratawp_edit_action . '". Use menu, index or other-theme.' );
}
