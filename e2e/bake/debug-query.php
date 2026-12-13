<?php
global $wpdb;
foreach ( array( array( 'wp_template_part', 'header' ), array( 'wp_template', 'landing' ) ) as $t ) {
	$args = array(
		'post_type'        => $t[0],
		'post_status'      => 'publish',
		'suppress_filters' => true,
		'tax_query'        => array( array( 'taxonomy' => 'wp_theme', 'field' => 'name', 'terms' => 'basic-theme' ) ),
		'name'             => $t[1],
		'numberposts'      => 2,
	);
	$posts = get_posts( $args );
	echo "DBG {$t[1]}: " . wp_json_encode( wp_list_pluck( $posts, 'ID' ) ) . "\n" . 'DBG sql: ' . $wpdb->last_query . "\n";
}
