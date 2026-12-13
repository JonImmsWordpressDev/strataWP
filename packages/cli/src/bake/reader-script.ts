/**
 * The PHP that `wp eval` runs on a site. It only reads: get_posts, get_block_template,
 * the post terms and a few site facts. Nothing is created, updated or deleted.
 *
 * `__THEME__` (a JSON string literal, after the slug check), `__START__` and `__END__` (PHP
 * expressions that build the markers from two string parts, so the literal never appears in the
 * command line) and `__VERSION__` are replaced in one pass by buildReaderCode.
 * Compatible with PHP 8.1 and WordPress 6.7+.
 */

export const START_MARKER = '<<<STRATAWP-BAKE>>>'
export const END_MARKER = '<<<END-STRATAWP-BAKE>>>'
export const READER_VERSION = 1

export const READER_PHP = String.raw`
$stratawp_theme = __THEME__;

$iso = static function ( $gmt ) {
	if ( ! is_string( $gmt ) || '' === $gmt || str_starts_with( $gmt, '0000' ) ) {
		return '';
	}
	$time = strtotime( $gmt . ' UTC' );
	return false === $time ? '' : gmdate( 'Y-m-d\TH:i:s\Z', $time );
};

$themed = static function ( $type, $theme, $extra = array() ) {
	return get_posts(
		$extra + array(
			'post_type'        => $type,
			'post_status'      => 'publish',
			'numberposts'      => -1,
			'orderby'          => 'name',
			'order'            => 'ASC',
			'suppress_filters' => true,
			'tax_query'        => array(
				array(
					'taxonomy' => 'wp_theme',
					'field'    => 'name',
					'terms'    => $theme,
				),
			),
		)
	);
};

$templates = array();
foreach ( array( 'wp_template', 'wp_template_part' ) as $type ) {
	foreach ( $themed( $type, $stratawp_theme ) as $post ) {
		$block  = get_block_template( $stratawp_theme . '//' . $post->post_name, $type );
		$area   = null;
		$origin = null;
		$plugin = null;
		if ( $block ) {
			if ( 'wp_template_part' === $type && isset( $block->area ) && is_string( $block->area ) ) {
				$area = $block->area;
			}
			if ( isset( $block->origin ) && is_string( $block->origin ) ) {
				$origin = $block->origin;
			}
			if ( isset( $block->plugin ) && is_string( $block->plugin ) ) {
				$plugin = $block->plugin;
			}
		}
		$templates[] = array(
			'type'        => $type,
			'slug'        => $post->post_name,
			'title'       => $post->post_title,
			'content'     => $post->post_content,
			'modifiedGmt' => $iso( $post->post_modified_gmt ),
			'area'        => $area,
			'origin'      => $origin,
			'plugin'      => $plugin,
		);
	}
}

$global_styles = null;
// Same pick as core: newest first, one post (ID breaks ties).
$styles_posts  = $themed(
	'wp_global_styles',
	$stratawp_theme,
	array(
		'numberposts' => 1,
		'orderby'     => array(
			'date' => 'DESC',
			'ID'   => 'DESC',
		),
	)
);
if ( ! empty( $styles_posts ) ) {
	$global_styles = array(
		'content'     => $styles_posts[0]->post_content,
		'modifiedGmt' => $iso( $styles_posts[0]->post_modified_gmt ),
	);
}

$navigation = array();
foreach ( get_posts(
	array(
		'post_type'        => 'wp_navigation',
		'post_status'      => 'publish',
		'numberposts'      => -1,
		'orderby'          => 'ID',
		'order'            => 'ASC',
		'suppress_filters' => true,
	)
) as $post ) {
	$navigation[] = array(
		'id'          => (int) $post->ID,
		'title'       => $post->post_title,
		'content'     => $post->post_content,
		'modifiedGmt' => $iso( $post->post_modified_gmt ),
	);
}

$synced = array();
foreach ( get_posts(
	array(
		'post_type'        => 'wp_block',
		'post_status'      => 'publish',
		'numberposts'      => -1,
		'orderby'          => 'ID',
		'order'            => 'ASC',
		'suppress_filters' => true,
	)
) as $post ) {
	if ( 'unsynced' === get_post_meta( $post->ID, 'wp_pattern_sync_status', true ) ) {
		continue;
	}
	$synced[] = array(
		'id'    => (int) $post->ID,
		'title' => $post->post_title,
	);
}

$other = array();
foreach ( array( 'wp_template', 'wp_template_part', 'wp_global_styles' ) as $type ) {
	foreach ( get_posts(
		array(
			'post_type'        => $type,
			'post_status'      => 'publish',
			'numberposts'      => -1,
			'orderby'          => 'ID',
			'order'            => 'ASC',
			'suppress_filters' => true,
		)
	) as $post ) {
		$names = wp_get_post_terms( $post->ID, 'wp_theme', array( 'fields' => 'names' ) );
		if ( is_wp_error( $names ) ) {
			continue;
		}
		foreach ( $names as $name ) {
			if ( $name !== $stratawp_theme ) {
				$other[] = array(
					'type'  => $type,
					'slug'  => $post->post_name,
					'theme' => $name,
				);
			}
		}
	}
}

echo __START__ . wp_json_encode(
	array(
		'readerVersion'  => __VERSION__,
		'site'           => array(
			'homeUrl'          => home_url(),
			'wpVersion'        => get_bloginfo( 'version' ),
			'activeStylesheet' => get_stylesheet(),
		),
		'theme'          => $stratawp_theme,
		'templates'      => $templates,
		'globalStyles'   => $global_styles,
		'navigation'     => $navigation,
		'syncedPatterns' => $synced,
		'otherThemes'    => $other,
	),
	JSON_HEX_TAG
) . __END__;
`
