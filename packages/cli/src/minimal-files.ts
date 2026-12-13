/**
 * Static files for the minimal template, kept out of create.ts (which runs
 * its CLI on import) so they can be tested.
 */
export function buildMinimalThemeJson(): Record<string, unknown> {
  return {
    $schema: 'https://schemas.wp.org/trunk/theme.json',
    version: 3,
    settings: {
      appearanceTools: true,
      layout: {
        contentSize: '800px',
        wideSize: '1200px',
      },
      typography: {
        fontFamilies: [
          { slug: 'system-font', name: 'System Font', fontFamily: 'system-ui, sans-serif' },
        ],
      },
    },
    styles: {
      typography: {
        fontFamily: 'var:preset|font-family|system-font',
      },
    },
  }
}

export function buildMinimalMainCss(name: string): string {
  return `/* Main stylesheet for ${name} */\n`
}

// The templates' wp:template-part already renders the header and footer
// landmarks, so the parts' outer group carries no tagName.
export function buildMinimalHeaderPart(): string {
  return `<!-- wp:group {"style":{"spacing":{"padding":{"top":"2rem","bottom":"2rem"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group" style="padding-top:2rem;padding-bottom:2rem">
    <!-- wp:group {"layout":{"type":"flex","flexWrap":"nowrap","justifyContent":"space-between"}} -->
    <div class="wp-block-group">
        <!-- wp:group {"style":{"spacing":{"blockGap":"var:preset|spacing|x-small"}},"layout":{"type":"flex","flexWrap":"nowrap","verticalAlignment":"center"}} -->
        <div class="wp-block-group">
            <!-- wp:site-logo {"width":48} /-->
            <!-- wp:site-title /-->
        </div>
        <!-- /wp:group -->
        <!-- wp:navigation /-->
    </div>
    <!-- /wp:group -->
</div>
<!-- /wp:group -->`
}

export function buildMinimalFooterPart(): string {
  return `<!-- wp:group {"style":{"spacing":{"padding":{"top":"2rem","bottom":"2rem"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group" style="padding-top:2rem;padding-bottom:2rem">
    <!-- wp:group {"layout":{"type":"flex","flexWrap":"nowrap","justifyContent":"center"}} -->
    <div class="wp-block-group">
        <!-- wp:paragraph -->
        <p>Built with StrataWP</p>
        <!-- /wp:paragraph -->
    </div>
    <!-- /wp:group -->
</div>
<!-- /wp:group -->`
}
