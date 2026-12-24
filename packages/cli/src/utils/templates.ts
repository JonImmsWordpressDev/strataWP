/**
 * Template generation utilities
 */

/** The posts list the archive, home and search templates share. */
function postsQuery(item: string, noResults = ''): string {
  return `    <!-- wp:query {"queryId":0,"query":{"perPage":10,"pages":0,"offset":0,"postType":"post","order":"desc","orderBy":"date","author":"","search":"","exclude":[],"sticky":"","inherit":true},"layout":{"type":"default"}} -->
    <div class="wp-block-query">
        <!-- wp:post-template -->
${item}
        <!-- /wp:post-template -->

        <!-- wp:query-pagination -->
            <!-- wp:query-pagination-previous /-->
            <!-- wp:query-pagination-numbers /-->
            <!-- wp:query-pagination-next /-->
        <!-- /wp:query-pagination -->${noResults}
    </div>
    <!-- /wp:query -->`
}

const POST_META = (
  indent: string
) => `${indent}<!-- wp:group {"layout":{"type":"flex","flexWrap":"nowrap"}} -->
${indent}<div class="wp-block-group">
${indent}    <!-- wp:post-date /-->
${indent}    <!-- wp:post-author /-->
${indent}</div>
${indent}<!-- /wp:group -->`

/**
 * Generate WordPress template HTML.
 *
 * Every template has one level 1 heading and a <main> the skip link can land
 * on. Its header and footer parts name no theme, so WordPress takes them from
 * the active one and the template survives a renamed theme folder.
 */
export function generateTemplateHTML(type: string): string {
  const singular = `    <!-- wp:post-title {"level":1} /-->
    <!-- wp:post-content {"layout":{"type":"constrained"}} /-->`

  const contents: Record<string, string> = {
    page: singular,

    single: `    <!-- wp:post-title {"level":1} /-->

    <!-- wp:post-featured-image /-->

${POST_META('    ')}

    <!-- wp:post-content {"layout":{"type":"constrained"}} /-->

    <!-- wp:post-terms {"term":"category"} /-->
    <!-- wp:post-terms {"term":"post_tag"} /-->`,

    archive: `    <!-- wp:query-title {"type":"archive"} /-->
    <!-- wp:term-description /-->

${postsQuery(`            <!-- wp:post-title {"isLink":true} /-->
            <!-- wp:post-excerpt /-->
            <!-- wp:post-date /-->`)}`,

    '404': `    <!-- wp:heading {"level":1} -->
    <h1 class="wp-block-heading">Page not found</h1>
    <!-- /wp:heading -->

    <!-- wp:paragraph -->
    <p>The page you are looking for might have been removed, had its name changed, or is temporarily unavailable.</p>
    <!-- /wp:paragraph -->

    <!-- wp:search {"label":"Search","showLabel":false,"placeholder":"Search...","buttonText":"Search"} /-->`,

    home: `    <!-- wp:heading {"level":1} -->
    <h1 class="wp-block-heading">Latest posts</h1>
    <!-- /wp:heading -->

${postsQuery(`            <!-- wp:post-featured-image {"isLink":true} /-->
            <!-- wp:post-title {"isLink":true} /-->
            <!-- wp:post-excerpt /-->
${POST_META('            ')}`)}`,

    search: `    <!-- wp:query-title {"type":"search"} /-->

    <!-- wp:search {"label":"Search","showLabel":false,"buttonText":"Search"} /-->

${postsQuery(
  `            <!-- wp:post-title {"isLink":true} /-->
            <!-- wp:post-excerpt /-->`,
  `

        <!-- wp:query-no-results -->
            <!-- wp:paragraph -->
            <p>No results found. Try a different search.</p>
            <!-- /wp:paragraph -->
        <!-- /wp:query-no-results -->`
)}`,

    custom: singular,
  }

  return `<!-- wp:template-part {"slug":"header","tagName":"header"} /-->

<!-- wp:group {"tagName":"main","anchor":"wp--skip-link--target","layout":{"type":"constrained"}} -->
<main class="wp-block-group" id="wp--skip-link--target">
${contents[type] ?? contents.custom}
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","tagName":"footer"} /-->
`
}

/**
 * Generate a block template part (parts/<slug>.html).
 *
 * Native blocks only, serialized the way the block editor saves them, so the
 * part opens in the Site Editor as valid blocks. No HTML comments other than
 * block delimiters, and no preset slugs, so it fits any theme.json.
 */
export function generatePartHTML(type: string): string {
  const parts: Record<string, string> = {
    header: `<!-- wp:group {"layout":{"type":"flex","flexWrap":"wrap","justifyContent":"space-between"}} -->
<div class="wp-block-group"><!-- wp:group {"layout":{"type":"flex","flexWrap":"nowrap"}} -->
<div class="wp-block-group"><!-- wp:site-logo /-->

<!-- wp:site-title {"level":0} /--></div>
<!-- /wp:group -->

<!-- wp:navigation /--></div>
<!-- /wp:group -->
`,

    footer: `<!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group"><!-- wp:group {"layout":{"type":"flex","flexWrap":"wrap","justifyContent":"space-between"}} -->
<div class="wp-block-group"><!-- wp:site-title {"level":0} /-->

<!-- wp:navigation {"overlayMenu":"never"} /--></div>
<!-- /wp:group --></div>
<!-- /wp:group -->
`,

    sidebar: `<!-- wp:group {"layout":{"type":"default"}} -->
<div class="wp-block-group"><!-- wp:search {"label":"Search","showLabel":false,"buttonText":"Search"} /-->

<!-- wp:heading {"level":3} -->
<h3 class="wp-block-heading">Recent posts</h3>
<!-- /wp:heading -->

<!-- wp:latest-posts /-->

<!-- wp:heading {"level":3} -->
<h3 class="wp-block-heading">Categories</h3>
<!-- /wp:heading -->

<!-- wp:categories /--></div>
<!-- /wp:group -->
`,

    content: `<!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group"><!-- wp:post-title {"level":1} /-->

<!-- wp:post-content {"layout":{"type":"constrained"}} /--></div>
<!-- /wp:group -->
`,

    custom: `<!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group"><!-- wp:paragraph {"placeholder":"Add blocks to this template part."} -->
<p></p>
<!-- /wp:paragraph --></div>
<!-- /wp:group -->
`,
  }

  return parts[type] || parts.custom
}

/**
 * Generate PHP component class
 */
export function generateComponentClass(name: string, namespace: string, _type: string): string {
  return `<?php
/**
 * ${name} Component
 *
 * @package ${namespace}
 */

namespace ${namespace}\\Components;

use StrataWP\\ComponentInterface;

/**
 * Class ${name}
 */
class ${name} implements ComponentInterface {
	/**
	 * Get component slug
	 *
	 * @return string
	 */
	public function get_slug(): string {
		return '${name.toLowerCase()}';
	}

	/**
	 * Initialize component
	 *
	 * @return void
	 */
	public function initialize(): void {
		// Add your initialization code here
		add_action( 'init', array( $this, 'register' ) );
	}

	/**
	 * Register component functionality
	 *
	 * @return void
	 */
	public function register(): void {
		// Add your registration code here
	}
}
`
}
