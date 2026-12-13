<?php
/**
 * Bake clear check: prints every Site Editor post, in any status including the trash, as JSON
 * between markers. The clear assertions compare these dumps before and after each step.
 * Run inside wp-env: `wp eval-file wp-content/stratawp-bake/dump-posts.php`.
 *
 * @package StrataWP
 */

$stratawp_dump_posts = get_posts(
	array(
		'post_type'        => array( 'wp_template', 'wp_template_part', 'wp_global_styles', 'wp_navigation', 'wp_block', 'wp_font_family', 'wp_font_face' ),
		'post_status'      => array( 'publish', 'draft', 'pending', 'private', 'future', 'trash' ),
		'numberposts'      => -1,
		'orderby'          => 'ID',
		'order'            => 'ASC',
		'suppress_filters' => true,
	)
);

$stratawp_dump_rows = array();
foreach ( $stratawp_dump_posts as $stratawp_dump_post ) {
	$stratawp_dump_themes = wp_get_post_terms( $stratawp_dump_post->ID, 'wp_theme', array( 'fields' => 'names' ) );
	$stratawp_dump_row    = array(
		'id'         => (int) $stratawp_dump_post->ID,
		'type'       => $stratawp_dump_post->post_type,
		'name'       => $stratawp_dump_post->post_name,
		'status'     => $stratawp_dump_post->post_status,
		'modified'   => $stratawp_dump_post->post_modified_gmt,
		'contentMd5' => md5( $stratawp_dump_post->post_content ),
		'themes'     => is_array( $stratawp_dump_themes ) ? array_values( $stratawp_dump_themes ) : array(),
	);
	if ( 'wp_global_styles' === $stratawp_dump_post->post_type ) {
		$stratawp_dump_row['content'] = $stratawp_dump_post->post_content;
	}
	$stratawp_dump_rows[] = $stratawp_dump_row;
}

echo '<<<STRATAWP-POSTS>>>' . wp_json_encode( $stratawp_dump_rows ) . '<<<END-STRATAWP-POSTS>>>';
