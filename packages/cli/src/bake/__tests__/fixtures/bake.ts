import type { SiteItem, SiteSnapshot } from '../../reader'
import { item } from './snapshot'

const T = '2026-11-20T12:00:00Z'
const OLD = '2026-08-09T12:00:00Z'

const withArea = (i: SiteItem, area: string | null, title = i.slug): SiteItem => ({
  ...i,
  area,
  title,
})

export const PAGE_DB =
  '<!-- wp:template-part {"slug":"header","theme":"example-theme"} /-->\n<!-- wp:post-content /-->'
export const HEADER_DB =
  '<!-- wp:navigation {"ref":6} /-->\n<!-- wp:paragraph --><p>Header</p><!-- /wp:paragraph -->'
export const SIDEBAR_DB =
  '<!-- wp:image -->\n<figure class="wp-block-image"><img src="https://example.com/wp-content/uploads/2026/01/a.png" alt=""/></figure>\n<!-- /wp:image -->'

/** A jonimms-shaped site with invented content: bake page/sidebar/header/landing, clear archive/single. */
export const bakeSnapshot: SiteSnapshot = {
  readerVersion: 2,
  styleVariation: null,
  fonts: [],
  site: { homeUrl: 'https://example.com', wpVersion: '6.7.1', activeStylesheet: 'example-theme' },
  theme: 'example-theme',
  templates: [
    item('wp_template', 'page', PAGE_DB, T),
    withArea(item('wp_template_part', 'sidebar', SIDEBAR_DB, T), null, 'Sidebar'),
    withArea(item('wp_template_part', 'header', HEADER_DB, T), 'header', 'Header'),
    { ...item('wp_template', 'landing', 'landing db', T), title: 'Landing' },
    item('wp_template', 'archive', 'archive db', OLD),
    item('wp_template', 'single', 'single db', OLD),
  ],
  globalStyles: null,
  navigation: [
    {
      id: 6,
      title: 'Main menu',
      content: '<!-- wp:navigation-link {"label":"Home","url":"https://example.com/"} /-->',
      modifiedGmt: OLD,
    },
  ],
  syncedPatterns: [],
  otherThemes: [],
}

export const BAKE_FILES: Record<string, string> = {
  'templates/page.html': 'page file',
  'parts/header.html': 'header file',
  'templates/archive.html': 'archive file',
  'templates/single.html': 'single file',
}
export const BAKE_DATES: Record<string, string> = {
  'templates/page.html': '2026-08-10T09:00:00+00:00',
  'parts/header.html': '2026-08-10T09:00:00+00:00',
  'templates/archive.html': '2026-11-19T09:00:00+00:00',
  'templates/single.html': '2026-11-19T09:00:00+00:00',
}
export const BAKE_THEME_JSON = '{\n  "version": 3,\n  "templateParts": []\n}\n'
