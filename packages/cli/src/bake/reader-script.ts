/**
 * The PHP that `wp eval` runs on a site. It only reads: get_posts, get_block_template,
 * the post terms, the posts that use synced patterns (a content search) and a few site facts.
 * Nothing is created, updated or deleted.
 *
 * `__THEME__` (a JSON string literal, after the slug check), `__START__` and `__END__` (PHP
 * expressions that build the markers from two string parts, so the literal never appears in the
 * command line) and `__VERSION__` are replaced in one pass by buildReaderCode.
 * Compatible with PHP 8.1 and WordPress 6.7+.
 */

export const START_MARKER = '<<<STRATAWP-BAKE>>>'
export const END_MARKER = '<<<END-STRATAWP-BAKE>>>'
export const READER_VERSION = 2

export const READER_PHP = String.raw`
$stratawp_theme = __THEME__;

$iso = static function ( $gmt ) {
	if ( ! is_string( $gmt ) || '' === $gmt || str_starts_with( $gmt, '0000' ) ) {
		return '';
	}
	$time = strtotime( $gmt . ' UTC' );
	return false === $time ? '' : gmdate( 'Y-m-d\TH:i:s\Z', $time );
};

// Whether the post's wp_theme term names include the theme.
$has_theme = static function ( $post, $theme ) {
	$names = wp_get_post_terms( $post->ID, 'wp_theme', array( 'fields' => 'names' ) );
	return ! is_wp_error( $names ) && is_array( $names ) && in_array( $theme, $names, true );
};

// The theme's published posts of a type. No tax_query: WP_Query drops it in some queries (one by
// slug, for example), so every post of the type is read and filtered by its terms here.
$themed = static function ( $type, $theme, $extra = array() ) use ( $has_theme ) {
	$posts = get_posts(
		$extra + array(
			'post_type'        => $type,
			'post_status'      => 'publish',
			'numberposts'      => -1,
			'orderby'          => 'name',
			'order'            => 'ASC',
			'suppress_filters' => true,
		)
	);
	return array_values(
		array_filter(
			$posts,
			static function ( $post ) use ( $has_theme, $theme ) {
				return $has_theme( $post, $theme );
			}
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

$global_styles   = null;
$style_variation = null;
// Same pick as core: the theme's newest record (ID breaks ties).
$styles_posts  = array_slice(
	$themed(
		'wp_global_styles',
		$stratawp_theme,
		array(
			'orderby' => array(
				'date' => 'DESC',
				'ID'   => 'DESC',
			),
		)
	),
	0,
	1
);
if ( ! empty( $styles_posts ) ) {
	$global_styles = array(
		'content'     => $styles_posts[0]->post_content,
		'modifiedGmt' => $iso( $styles_posts[0]->post_modified_gmt ),
	);
	// Core titles the default record "Custom Styles" (untranslated), the Site Editor shows that
	// title translated, and choosing its "Default" variation stores the translated "Default" as
	// the content title. Each of those, in English or in the site's language, means no
	// variation. Any other title names one; failing that, a selected variation leaves its own
	// title key in the stored settings.
	$plain_titles = array( 'Custom Styles', translate( 'Custom Styles', 'default' ), 'Default', translate( 'Default', 'default' ) );
	$styles_title = trim( (string) $styles_posts[0]->post_title );
	if ( '' !== $styles_title && ! in_array( $styles_title, $plain_titles, true ) ) {
		$style_variation = $styles_title;
	} else {
		$styles_data = json_decode( $styles_posts[0]->post_content, true );
		if ( is_array( $styles_data ) && isset( $styles_data['title'] ) && is_string( $styles_data['title'] ) ) {
			$inner_title = trim( $styles_data['title'] );
			if ( '' !== $inner_title && ! in_array( $inner_title, $plain_titles, true ) ) {
				$style_variation = $inner_title;
			}
		}
	}
}

$fonts = array();
if ( function_exists( 'wp_get_font_dir' ) ) {
	$font_dir  = wp_get_font_dir();
	$font_base = rtrim( (string) ( $font_dir['url'] ?? '' ), '/' ) . '/';
	foreach ( get_posts(
		array(
			'post_type'        => 'wp_font_family',
			'post_status'      => 'publish',
			'numberposts'      => -1,
			'orderby'          => 'ID',
			'order'            => 'ASC',
			'suppress_filters' => true,
		)
	) as $family_post ) {
		$family = json_decode( $family_post->post_content, true );
		if ( ! is_array( $family ) || ! isset( $family['fontFamily'] ) || ! is_string( $family['fontFamily'] ) ) {
			continue;
		}
		$faces = array();
		foreach ( get_posts(
			array(
				'post_type'        => 'wp_font_face',
				'post_status'      => 'publish',
				'post_parent'      => $family_post->ID,
				'numberposts'      => -1,
				'orderby'          => 'ID',
				'order'            => 'ASC',
				'suppress_filters' => true,
			)
		) as $face_post ) {
			$face = json_decode( $face_post->post_content, true );
			if ( ! is_array( $face ) ) {
				continue;
			}
			$src = $face['src'] ?? '';
			if ( is_array( $src ) ) {
				$src = reset( $src );
			}
			$src  = is_string( $src ) ? $src : '';
			$file = null;
			if ( '' !== $src && str_starts_with( $src, $font_base ) ) {
				$path = wp_parse_url( $src, PHP_URL_PATH );
				$file = is_string( $path ) && '' !== basename( $path ) ? basename( $path ) : null;
			}
			$faces[] = array(
				'fontWeight' => isset( $face['fontWeight'] ) ? (string) $face['fontWeight'] : '400',
				'fontStyle'  => isset( $face['fontStyle'] ) ? (string) $face['fontStyle'] : 'normal',
				'src'        => $src,
				'file'       => $file,
			);
		}
		$fonts[] = array(
			'slug'       => isset( $family['slug'] ) && is_string( $family['slug'] ) ? $family['slug'] : $family_post->post_name,
			'name'       => isset( $family['name'] ) && is_string( $family['name'] ) ? $family['name'] : $family_post->post_title,
			'fontFamily' => $family['fontFamily'],
			'faces'      => $faces,
		);
	}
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

// Every post that uses a synced pattern through a core/block ref, nested blocks included, by
// pattern ID. Trashed posts, auto-drafts and revisions do not count. A clear of the pattern
// waits until its only uses are this theme's templates and parts that clear with it.
// The posts whose content holds a block comment of core/block, by ID, of every type but revisions
// and every status but trash, auto-draft and inherit. A content search, then parse_blocks decides.
$block_users = static function () {
	$found = array();
	foreach ( array( 'wp:block', 'wp:core/block' ) as $needle ) {
		foreach ( get_posts(
			array(
				'post_type'        => array_values( array_diff( get_post_types(), array( 'revision' ) ) ),
				'post_status'      => array_values( array_diff( get_post_stati(), array( 'trash', 'auto-draft', 'inherit' ) ) ),
				's'                => $needle,
				'sentence'         => true,
				'search_columns'   => array( 'post_content' ),
				'numberposts'      => -1,
				'orderby'          => 'ID',
				'order'            => 'ASC',
				'suppress_filters' => true,
			)
		) as $post ) {
			$found[ (int) $post->ID ] = $post;
		}
	}
	ksort( $found );
	return array_values( $found );
};
$collect_refs = static function ( $blocks, &$refs ) use ( &$collect_refs ) {
	foreach ( $blocks as $block ) {
		$attrs = isset( $block['attrs'] ) && is_array( $block['attrs'] ) ? $block['attrs'] : array();
		if ( 'core/block' === ( $block['blockName'] ?? '' ) && isset( $attrs['ref'] ) && is_numeric( $attrs['ref'] ) ) {
			$refs[ (int) $attrs['ref'] ] = true;
		}
		if ( ! empty( $block['innerBlocks'] ) && is_array( $block['innerBlocks'] ) ) {
			$collect_refs( $block['innerBlocks'], $refs );
		}
	}
};
$pattern_uses = array();
foreach ( $block_users() as $row ) {
	$refs = array();
	$collect_refs( parse_blocks( (string) $row->post_content ), $refs );
	$own  = in_array( $row->post_type, array( 'wp_template', 'wp_template_part' ), true ) && $has_theme( $row, $stratawp_theme );
	foreach ( array_keys( $refs ) as $ref ) {
		$pattern_uses[ $ref ][] = array(
			'id'       => (int) $row->ID,
			'type'     => (string) $row->post_type,
			'slug'     => (string) $row->post_name,
			'ownTheme' => $own,
		);
	}
}

$synced   = array();
$unsynced = array();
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
		$unsynced[] = array(
			'id'    => (int) $post->ID,
			'slug'  => $post->post_name,
			'title' => $post->post_title,
		);
		continue;
	}
	$uses = array();
	foreach ( $pattern_uses[ (int) $post->ID ] ?? array() as $use ) {
		if ( (int) $post->ID !== $use['id'] ) {
			$uses[] = $use;
		}
	}
	$synced[] = array(
		'id'          => (int) $post->ID,
		'slug'        => $post->post_name,
		'title'       => $post->post_title,
		'content'     => $post->post_content,
		'modifiedGmt' => $iso( $post->post_modified_gmt ),
		'usedBy'      => $uses,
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
		'readerVersion'    => __VERSION__,
		'site'             => array(
			'homeUrl'          => home_url(),
			'wpVersion'        => get_bloginfo( 'version' ),
			'activeStylesheet' => get_stylesheet(),
		),
		'theme'            => $stratawp_theme,
		'templates'        => $templates,
		'globalStyles'     => $global_styles,
		'styleVariation'   => $style_variation,
		'fonts'            => $fonts,
		'navigation'       => $navigation,
		'syncedPatterns'   => $synced,
		'unsyncedPatterns' => $unsynced,
		'otherThemes'      => $other,
	),
	JSON_HEX_TAG
) . __END__;
`
