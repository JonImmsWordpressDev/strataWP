<?php
$base = array(
	'post_type'   => 'wp_template_part',
	'post_status' => 'publish',
	'name'        => 'header',
	'numberposts' => 2,
	'fields'      => 'ids',
);
$variants = array(
	'name-suppress' => array( 'suppress_filters' => true, 'tax_query' => array( array( 'taxonomy' => 'wp_theme', 'field' => 'name', 'terms' => 'basic-theme' ) ) ),
	'slug-suppress' => array( 'suppress_filters' => true, 'tax_query' => array( array( 'taxonomy' => 'wp_theme', 'field' => 'slug', 'terms' => 'basic-theme' ) ) ),
	'name-filters'  => array( 'suppress_filters' => false, 'tax_query' => array( array( 'taxonomy' => 'wp_theme', 'field' => 'name', 'terms' => 'basic-theme' ) ) ),
);
foreach ( $variants as $label => $extra ) {
	$q = new WP_Query( array_merge( $base, $extra, array( 'posts_per_page' => 2 ) ) );
	echo "DBG {$label}: " . wp_json_encode( $q->posts ) . ' ' . preg_replace( '/\s+/', ' ', $q->request ) . "\n";
}
echo 'DBG terms: ' . wp_json_encode( get_terms( array( 'taxonomy' => 'wp_theme', 'hide_empty' => false ) ) ) . "\n";
