/**
 * Template generation utilities
 */

/**
 * Generate WordPress template HTML
 */
export function generateTemplateHTML(type: string, slug: string): string {
  const templates: Record<string, string> = {
    page: `<!-- wp:template-part {"slug":"header","theme":"${slug}","tagName":"header"} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- wp:post-title /-->
    <!-- wp:post-content /-->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","theme":"${slug}","tagName":"footer"} /-->`,

    single: `<!-- wp:template-part {"slug":"header","theme":"${slug}","tagName":"header"} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- wp:post-title /-->

    <!-- wp:post-featured-image /-->

    <!-- wp:group {"layout":{"type":"flex","flexWrap":"nowrap"}} -->
    <div class="wp-block-group">
        <!-- wp:post-date /-->
        <!-- wp:post-author /-->
    </div>
    <!-- /wp:group -->

    <!-- wp:post-content /-->

    <!-- wp:post-terms {"term":"category"} /-->
    <!-- wp:post-terms {"term":"post_tag"} /-->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","theme":"${slug}","tagName":"footer"} /-->`,

    archive: `<!-- wp:template-part {"slug":"header","theme":"${slug}","tagName":"header"} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- wp:query-title {"type":"archive"} /-->
    <!-- wp:term-description /-->

    <!-- wp:query {"queryId":0,"query":{"perPage":10,"pages":0,"offset":0,"postType":"post","order":"desc","orderBy":"date","author":"","search":"","exclude":[],"sticky":"","inherit":true}} -->
    <div class="wp-block-query">
        <!-- wp:post-template -->
            <!-- wp:post-title {"isLink":true} /-->
            <!-- wp:post-excerpt /-->
            <!-- wp:post-date /-->
        <!-- /wp:post-template -->

        <!-- wp:query-pagination -->
            <!-- wp:query-pagination-previous /-->
            <!-- wp:query-pagination-numbers /-->
            <!-- wp:query-pagination-next /-->
        <!-- /wp:query-pagination -->
    </div>
    <!-- /wp:query -->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","theme":"${slug}","tagName":"footer"} /-->`,

    '404': `<!-- wp:template-part {"slug":"header","theme":"${slug}","tagName":"header"} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- wp:heading {"level":1} -->
    <h1>404 - Page Not Found</h1>
    <!-- /wp:heading -->

    <!-- wp:paragraph -->
    <p>The page you are looking for might have been removed, had its name changed, or is temporarily unavailable.</p>
    <!-- /wp:paragraph -->

    <!-- wp:search {"label":"Search","showLabel":false,"placeholder":"Search..."} /-->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","theme":"${slug}","tagName":"footer"} /-->`,

    home: `<!-- wp:template-part {"slug":"header","theme":"${slug}","tagName":"header"} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- wp:query {"queryId":0,"query":{"perPage":10,"pages":0,"offset":0,"postType":"post","order":"desc","orderBy":"date","author":"","search":"","exclude":[],"sticky":"","inherit":true}} -->
    <div class="wp-block-query">
        <!-- wp:post-template -->
            <!-- wp:post-featured-image {"isLink":true} /-->
            <!-- wp:post-title {"isLink":true} /-->
            <!-- wp:post-excerpt /-->
            <!-- wp:group {"layout":{"type":"flex","flexWrap":"nowrap"}} -->
            <div class="wp-block-group">
                <!-- wp:post-date /-->
                <!-- wp:post-author /-->
            </div>
            <!-- /wp:group -->
        <!-- /wp:post-template -->

        <!-- wp:query-pagination -->
            <!-- wp:query-pagination-previous /-->
            <!-- wp:query-pagination-numbers /-->
            <!-- wp:query-pagination-next /-->
        <!-- /wp:query-pagination -->
    </div>
    <!-- /wp:query -->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","theme":"${slug}","tagName":"footer"} /-->`,

    search: `<!-- wp:template-part {"slug":"header","theme":"${slug}","tagName":"header"} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- wp:query-title {"type":"search"} /-->

    <!-- wp:search {"label":"Search","showLabel":false} /-->

    <!-- wp:query {"queryId":0,"query":{"perPage":10,"pages":0,"offset":0,"postType":"post","order":"desc","orderBy":"date","author":"","search":"","exclude":[],"sticky":"","inherit":true}} -->
    <div class="wp-block-query">
        <!-- wp:post-template -->
            <!-- wp:post-title {"isLink":true} /-->
            <!-- wp:post-excerpt /-->
        <!-- /wp:post-template -->

        <!-- wp:query-pagination -->
            <!-- wp:query-pagination-previous /-->
            <!-- wp:query-pagination-numbers /-->
            <!-- wp:query-pagination-next /-->
        <!-- /wp:query-pagination -->

        <!-- wp:query-no-results -->
            <!-- wp:paragraph -->
            <p>No results found. Try a different search.</p>
            <!-- /wp:paragraph -->
        <!-- /wp:query-no-results -->
    </div>
    <!-- /wp:query -->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","theme":"${slug}","tagName":"footer"} /-->`,

    custom: `<!-- wp:template-part {"slug":"header","theme":"${slug}","tagName":"header"} /-->

<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
    <!-- Add your custom content here -->
</main>
<!-- /wp:group -->

<!-- wp:template-part {"slug":"footer","theme":"${slug}","tagName":"footer"} /-->`,
  }

  return templates[type] || templates.custom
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

<!-- wp:site-title /--></div>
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
