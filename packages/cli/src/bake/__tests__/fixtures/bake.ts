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

const UPLOADS_FONTS = 'https://example.com/wp-content/uploads/fonts/'

const fontFace = (family: string, file: string, weight: string) => ({
  fontFamily: family,
  fontWeight: weight,
  fontStyle: 'normal',
  src: [`${UPLOADS_FONTS}${file}`],
})

/** A theme.json the admin's Global Styles are baked into. */
export const STYLES_THEME_JSON = `{
  "version": 3,
  "settings": {
    "color": {
      "palette": [
        { "slug": "primary", "color": "#000000", "name": "Primary" },
        { "slug": "secondary", "color": "#666666", "name": "Secondary" }
      ]
    },
    "typography": {
      "fontFamilies": [
        { "slug": "system", "name": "System", "fontFamily": "system-ui, sans-serif" }
      ]
    }
  },
  "styles": {
    "color": { "text": "#222222" }
  },
  "templateParts": []
}
`

/**
 * The admin changed `primary`, added `custom-brand`, set the body font to `inter` (installed
 * through the Font Library with two local faces) and activated `mono`, which nothing uses.
 */
export const STYLES_RECORD = JSON.stringify({
  version: 3,
  isGlobalStylesUserThemeJSON: true,
  settings: {
    color: {
      palette: {
        theme: [
          { slug: 'primary', color: '#123456', name: 'Primary' },
          { slug: 'secondary', color: '#666666', name: 'Secondary' },
        ],
        custom: [{ slug: 'custom-brand', color: '#abcdef', name: 'Brand' }],
      },
    },
    typography: {
      fontFamilies: {
        custom: [
          {
            slug: 'inter',
            name: 'Inter',
            fontFamily: 'Inter, sans-serif',
            fontFace: [
              fontFace('Inter', 'inter-400.woff2', '400'),
              fontFace('Inter', 'inter-700.woff2', '700'),
            ],
          },
          {
            slug: 'mono',
            name: 'Mono',
            fontFamily: 'Mono, monospace',
            fontFace: [fontFace('Mono', 'mono-400.woff2', '400')],
          },
        ],
      },
    },
  },
  styles: { typography: { fontFamily: 'var:preset|font-family|inter' } },
})

const libraryFont = (slug: string, name: string, family: string, weights: string[]) => ({
  slug,
  name,
  fontFamily: family,
  faces: weights.map((w) => ({
    fontWeight: w,
    fontStyle: 'normal',
    src: `${UPLOADS_FONTS}${slug}-${w}.woff2`,
    file: `${slug}-${w}.woff2`,
  })),
})

export const INTER = libraryFont('inter', 'Inter', 'Inter, sans-serif', ['400', '700'])
export const MONO = libraryFont('mono', 'Mono', 'Mono, monospace', ['400'])
export const LORA = libraryFont('lora', 'Lora', 'Lora, serif', ['400'])

/** Invented bytes for a font file. */
export const fontBytes = (name: string) => Buffer.from([0, 1, 2, 255, ...Buffer.from(name)])

/** The styles site: no templates, the record above, inter and mono in the Font Library. */
export const stylesSnapshot: SiteSnapshot = {
  ...bakeSnapshot,
  templates: [],
  globalStyles: { content: STYLES_RECORD, modifiedGmt: T },
  fonts: [INTER, MONO],
}
