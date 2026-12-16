import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import type { SiteItem, SiteSnapshot, SyncedPattern } from '../../reader'

export const item = (
  type: SiteItem['type'],
  slug: string,
  content: string,
  modifiedGmt: string
): SiteItem => ({
  type,
  slug,
  title: slug,
  content,
  modifiedGmt,
  area: null,
  origin: null,
  plugin: null,
})

const HEADER_DB =
  '<!-- wp:navigation {"ref":6} /-->\n<!-- wp:paragraph --><p>Header</p><!-- /wp:paragraph -->'

/** A synced pattern of the jonimms-shaped data, used by nothing. */
export const SAMPLE_PATTERN: SyncedPattern = {
  id: 9,
  slug: 'sample-home-page-copy',
  title: 'Sample home page copy',
  content: '<!-- wp:paragraph --><p>Sample home page copy</p><!-- /wp:paragraph -->',
  modifiedGmt: '2026-08-09T12:00:00Z',
  usedBy: [],
}

export const snapshot: SiteSnapshot = {
  readerVersion: 2,
  styleVariation: null,
  fonts: [],
  site: { homeUrl: 'https://example.com', wpVersion: '6.7.1', activeStylesheet: 'example-theme' },
  theme: 'example-theme',
  templates: [
    item('wp_template', 'page', 'page db', '2026-11-20T12:00:00Z'),
    item('wp_template_part', 'header', HEADER_DB, '2026-11-20T12:00:00Z'),
    item('wp_template_part', 'footer', 'footer db', '2026-11-20T12:00:00Z'),
    item('wp_template', 'single', 'single db', '2026-08-09T12:00:00Z'),
    item('wp_template', 'archive', 'archive db', '2026-08-09T12:00:00Z'),
    item('wp_template', 'front-page', 'front-page db', '2026-08-09T12:00:00Z'),
  ],
  globalStyles: {
    content: '{"version": 3, "isGlobalStylesUserThemeJSON": true}',
    modifiedGmt: '2026-08-09T12:00:00Z',
  },
  navigation: [
    {
      id: 6,
      title: 'Main menu',
      content: '<!-- wp:navigation-link /-->',
      modifiedGmt: '2026-08-09T12:00:00Z',
    },
  ],
  syncedPatterns: [],
  otherThemes: [{ type: 'wp_template', slug: 'home', theme: 'old-theme' }],
}

export const FILES: Record<string, string> = {
  'templates/page.html': 'page file',
  'parts/header.html': 'header file',
  'parts/footer.html': 'footer file',
  'templates/single.html': 'single file',
  'templates/archive.html': 'archive file',
  'templates/front-page.html': 'front-page file',
}
export const DATES: Record<string, string> = {
  'templates/page.html': '2026-08-10T09:00:00+00:00',
  'parts/header.html': '2026-08-10T09:00:00+00:00',
  'parts/footer.html': '2026-08-10T09:00:00+00:00',
  'templates/single.html': '2026-11-19T09:00:00+00:00',
  'templates/archive.html': '2026-11-19T09:00:00+00:00',
  'templates/front-page.html': '2026-11-10T09:00:00+00:00',
}

export function themeDir(dirs: string[], extra: Record<string, string> = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-plan-'))
  dirs.push(dir)
  for (const [rel, content] of Object.entries({ ...FILES, ...extra })) {
    fs.outputFileSync(path.join(dir, rel), content)
  }
  return dir
}
export const committedAt = async (rel: string) => DATES[rel] ?? null
