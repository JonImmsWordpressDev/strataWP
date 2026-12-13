import { afterEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { buildPlan } from '../plan'
import { formatPlanText } from '../format'
import { normalise, sha256 } from '../hash'
import { stylesDbHash, stylesFileHash } from '../styles'
import type { SiteItem, SiteSnapshot } from '../reader'
import type { BakeManifest } from '../manifest'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))

const item = (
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

export const snapshot: SiteSnapshot = {
  readerVersion: 1,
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
  syncedPatterns: [{ id: 9, title: 'Sample home page copy' }],
  otherThemes: [{ type: 'wp_template', slug: 'home', theme: 'old-theme' }],
}

const FILES: Record<string, string> = {
  'templates/page.html': 'page file',
  'parts/header.html': 'header file',
  'parts/footer.html': 'footer file',
  'templates/single.html': 'single file',
  'templates/archive.html': 'archive file',
  'templates/front-page.html': 'front-page file',
}
const DATES: Record<string, string> = {
  'templates/page.html': '2026-08-10T09:00:00+00:00',
  'parts/header.html': '2026-08-10T09:00:00+00:00',
  'parts/footer.html': '2026-08-10T09:00:00+00:00',
  'templates/single.html': '2026-11-19T09:00:00+00:00',
  'templates/archive.html': '2026-11-19T09:00:00+00:00',
  'templates/front-page.html': '2026-11-10T09:00:00+00:00',
}

function themeDir(extra: Record<string, string> = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-plan-'))
  dirs.push(dir)
  for (const [rel, content] of Object.entries({ ...FILES, ...extra })) {
    fs.outputFileSync(path.join(dir, rel), content)
  }
  return dir
}
const committedAt = async (rel: string) => DATES[rel] ?? null

describe('buildPlan', () => {
  it('plans the jonimms-shaped fixture', async () => {
    const plan = await buildPlan({
      environment: 'local',
      themeDir: themeDir(),
      snapshot,
      manifest: null,
      committedAt,
    })
    expect(plan.driftCount).toBe(6)
    const by = (key: string) => plan.items.find((i) => i.key === key)
    for (const k of ['template:page', 'part:header', 'part:footer']) {
      expect(by(k)?.classification).toMatchObject({ status: 'bake', suggested: true })
    }
    for (const k of ['template:single', 'template:archive', 'template:front-page']) {
      expect(by(k)?.classification).toMatchObject({ status: 'clear', suggested: true })
    }
    expect(by('part:header')?.references.map((r) => r.kind)).toContain('menu')
    expect(by('part:header')?.file).toBe('parts/header.html')
    expect(plan.items.find((i) => i.kind === 'styles')).toBeUndefined()
    expect(plan.notBaked).toEqual([{ kind: 'synced-pattern', title: 'Sample home page copy' }])
    expect(plan.otherThemes).toEqual(snapshot.otherThemes)
    expect(plan.warnings).toEqual([])
    expect(formatPlanText(plan)).toMatchSnapshot()
  })

  it('lists only parts with only: ["parts"]', async () => {
    const plan = await buildPlan({
      environment: 'local',
      themeDir: themeDir(),
      snapshot,
      manifest: null,
      only: ['parts'],
      committedAt,
    })
    expect(plan.items.map((i) => i.key)).toEqual(['part:header', 'part:footer'])
  })

  it('warns when the active theme differs and when nothing is in git', async () => {
    const plan = await buildPlan({
      environment: 'local',
      themeDir: themeDir(),
      snapshot: { ...snapshot, site: { ...snapshot.site, activeStylesheet: 'other' } },
      manifest: null,
      committedAt: async () => null,
    })
    expect(plan.warnings).toEqual([
      "the site's active theme is other; planning for example-theme",
      'the theme folder is not in git, so no date suggestions can be made',
    ])
    expect(plan.items.every((i) => i.classification.status === 'conflict')).toBe(true)
    expect(plan.items[0].classification.reason).toBe('file has no commit date')
  })

  it('treats a template with no theme file as new in the Site Editor', async () => {
    const plan = await buildPlan({
      environment: 'local',
      themeDir: themeDir(),
      snapshot: {
        ...snapshot,
        templates: [item('wp_template', 'search', 'search db', '2026-08-09T12:00:00Z')],
      },
      manifest: null,
      committedAt,
    })
    expect(plan.items[0].classification).toMatchObject({
      status: 'bake',
      reason: 'new in the Site Editor',
    })
    expect(plan.warnings).toEqual([])
  })

  it('handles Global Styles: in step, drifted, and missing theme.json', async () => {
    const withStyles = (content: string): SiteSnapshot => ({
      ...snapshot,
      templates: [],
      globalStyles: { content, modifiedGmt: '2026-11-20T12:00:00Z' },
    })
    const base = {
      environment: 'local',
      manifest: null,
      committedAt: async () => '2026-08-10T09:00:00+00:00',
    }
    const user = '{"settings":{"layout":{"contentSize":"700px"}}}'

    const inStep = await buildPlan({
      ...base,
      themeDir: themeDir({ 'theme.json': '{"settings":{"layout":{"contentSize":"700px"}}}' }),
      snapshot: withStyles(user),
    })
    expect(inStep.items[0].classification).toMatchObject({ status: 'in-step', basis: 'equal' })
    expect(inStep.driftCount).toBe(0)

    const drift = await buildPlan({
      ...base,
      themeDir: themeDir({ 'theme.json': '{"settings":{"layout":{"contentSize":"600px"}}}' }),
      snapshot: withStyles(user),
    })
    expect(drift.items[0]).toMatchObject({
      key: 'styles',
      file: 'theme.json',
      classification: { status: 'bake', suggested: true },
    })

    await expect(
      buildPlan({ ...base, themeDir: themeDir(), snapshot: withStyles(user) })
    ).rejects.toThrow(/theme\.json/)
    await expect(
      buildPlan({
        ...base,
        themeDir: themeDir({ 'theme.json': '{nope' }),
        snapshot: withStyles(user),
      })
    ).rejects.toThrow(/theme\.json/)
  })

  it('uses the manifest and reports edited menus', async () => {
    const dir = themeDir()
    const themeJson = { settings: { layout: { contentSize: '600px' } } }
    fs.outputFileSync(path.join(dir, 'theme.json'), JSON.stringify(themeJson))
    const user = { settings: { layout: { contentSize: '700px' } } }
    const manifest: BakeManifest = {
      version: 1,
      environments: {
        local: {
          items: {
            'template:single': {
              dbHash: sha256(normalise('single db')),
              fileHash: sha256(normalise('single file')),
              bakedAt: '2026-10-01T00:00:00Z',
              resolution: 'bake',
            },
            styles: {
              dbHash: stylesDbHash(user),
              fileHash: stylesFileHash(themeJson),
              bakedAt: '2026-10-01T00:00:00Z',
              resolution: 'bake',
            },
          },
          menus: { '6': { hash: 'stale', inlinedInto: ['parts/header.html'] } },
          pendingClear: [],
          openFlags: [],
        },
      },
    }
    const plan = await buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot: {
        ...snapshot,
        globalStyles: { content: JSON.stringify(user), modifiedGmt: '2026-11-20T12:00:00Z' },
      },
      manifest,
      committedAt,
    })
    expect(plan.items.find((i) => i.key === 'template:single')?.classification).toMatchObject({
      status: 'in-step',
      basis: 'manifest',
    })
    expect(plan.items.find((i) => i.key === 'styles')?.classification).toMatchObject({
      status: 'in-step',
      basis: 'manifest',
    })
    expect(plan.openMenus).toEqual([
      { id: 6, title: 'Main menu', inlinedInto: ['parts/header.html'] },
    ])
  })
})
