<?php
/**
 * Title: Front page
 * Slug: strata-advanced/front-page
 * Inserter: no
 *
 * The page chosen under Settings > Reading, or the sample home page until one is.
 */

$strata_advanced_home = 'page' === get_option( 'show_on_front' ) ? get_post( (int) get_option( 'page_on_front' ) ) : null;

if ( $strata_advanced_home instanceof WP_Post ) :
	// Every page needs one main heading: use the page's title unless its content has its own.
	if ( ! preg_match( '/<h1[\s>]/i', $strata_advanced_home->post_content ) ) :
		?>
<!-- wp:group {"tagName":"header","className":"entry-header","style":{"spacing":{"padding":{"top":"var:preset|spacing|small"}}},"layout":{"type":"constrained"}} -->
<header class="wp-block-group entry-header" style="padding-top:var(--wp--preset--spacing--small)">
	<!-- wp:post-title {"level":1} /-->
</header>
<!-- /wp:group -->
		<?php
	endif;
	?>
<!-- wp:post-content {"align":"full","layout":{"type":"constrained"}} /-->
<?php else : ?>
<!-- wp:pattern {"slug":"strata-advanced/home-content"} /-->
<?php endif; ?>
