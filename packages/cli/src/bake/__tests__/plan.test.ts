import { afterEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import { buildPlan } from '../plan'
import { formatPlanText } from '../format'
import { normalise, sha256 } from '../hash'
import { stylesDbHash, stylesFileHash } from '../styles'
import {
  SAMPLE_PATTERN,
  committedAt,
  item,
  snapshot,
  themeDir as makeThemeDir,
} from './fixtures/snapshot'
import type { SiteSnapshot } from '../reader'
import type { BakeManifest } from '../manifest'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))
const themeDir = (extra: Record<string, string> = {}) => makeThemeDir(dirs, extra)

describe('buildPlan', () => {
  it('plans the jonimms-shaped fixture', async () => {
    const plan = await buildPlan({
      environment: 'local',
      themeDir: themeDir(),
      snapshot: { ...snapshot, syncedPatterns: [SAMPLE_PATTERN] },
      manifest: null,
      committedAt,
    })
    expect(plan.driftCount).toBe(7)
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
    // The synced pattern is new to the theme: bake it into patterns/<slug>.php.
    expect(by('pattern:sample-home-page-copy')).toMatchObject({
      kind: 'pattern',
      file: 'patterns/sample-home-page-copy.php',
      classification: { status: 'bake', suggested: true, reason: 'new in the Site Editor' },
    })
    expect(plan.patterns).toEqual([
      {
        id: 9,
        key: 'pattern:sample-home-page-copy',
        slug: 'example-theme/sample-home-page-copy',
        status: 'bake',
      },
    ])
    expect(plan.notBaked).toEqual([])
    expect(plan.otherThemes).toEqual(snapshot.otherThemes)
    expect(plan.warnings).toEqual([])
    expect(formatPlanText(plan)).toMatchSnapshot()
  })

  it('lists every unsynced pattern as not baked, whatever only selects', async () => {
    for (const only of [undefined, ['parts' as const]]) {
      const plan = await buildPlan({
        environment: 'local',
        themeDir: themeDir(),
        snapshot: {
          ...snapshot,
          unsyncedPatterns: [
            { id: 12, slug: 'pricing', title: 'Pricing' },
            { id: 13, slug: 'faq', title: 'FAQ' },
          ],
        },
        manifest: null,
        only,
        committedAt,
      })
      expect(plan.notBaked).toEqual([
        {
          kind: 'unsynced-pattern',
          title: 'Pricing',
          reason: 'unsynced pattern: copy it into patterns/ by hand, or make it synced',
        },
        {
          kind: 'unsynced-pattern',
          title: 'FAQ',
          reason: 'unsynced pattern: copy it into patterns/ by hand, or make it synced',
        },
      ])
      expect(plan.items.some((i) => i.key.startsWith('pattern:'))).toBe(false)
      expect(formatPlanText(plan)).toContain(
        'pattern "Pricing" → not baked: unsynced pattern: copy it into patterns/ by hand, or make it synced'
      )
    }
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
      inGit: async () => false,
    })
    expect(plan.warnings).toEqual([
      "the site's active theme is other; planning for example-theme",
      'the theme folder is not in git, so no date suggestions can be made',
    ])
    expect(plan.items.every((i) => i.classification.status === 'conflict')).toBe(true)
    expect(plan.items[0].classification.reason).toBe('file has no commit date')
  })

  it('says uncommitted changes, not "not in git", when the folder is in git', async () => {
    const plan = await buildPlan({
      environment: 'local',
      themeDir: themeDir(),
      snapshot,
      manifest: null,
      committedAt: async () => null,
      inGit: async () => true,
    })
    expect(plan.warnings).toEqual(['no listed theme file has a commit date (uncommitted changes?)'])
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

  describe('menu refresh', () => {
    const H_OLD = sha256(normalise('old menu'))
    const menuManifest = (hash: string): BakeManifest => ({
      version: 1,
      environments: {
        local: {
          items: {
            'part:header': {
              dbHash: sha256(normalise(HEADER)),
              fileHash: sha256(normalise('header file')),
              bakedAt: '2026-10-01T00:00:00Z',
              resolution: 'bake',
            },
          },
          menus: { '6': { hash, inlinedInto: ['parts/header.html'] } },
          pendingClear: [],
          openFlags: [],
        },
      },
    })
    const HEADER = '<!-- wp:navigation {"ref":6} /-->'
    const snap = (): SiteSnapshot => ({
      ...snapshot,
      templates: [item('wp_template_part', 'header', HEADER, '2026-08-01T00:00:00Z')],
      navigation: [
        { id: 6, title: 'Main menu', content: 'new menu', modifiedGmt: '2026-11-01T00:00:00Z' },
      ],
    })
    const run = (manifest: BakeManifest) =>
      buildPlan({
        environment: 'local',
        themeDir: themeDir({ 'parts/header.html': 'header file' }),
        snapshot: snap(),
        manifest,
        committedAt,
        only: ['parts'],
      })

    it('marks an in-step file for a refresh when its inlined menu was edited', async () => {
      const plan = await run(menuManifest(H_OLD))
      const header = plan.items.find((i) => i.key === 'part:header')
      expect(header?.classification).toEqual({
        status: 'bake',
        basis: 'manifest',
        suggested: false,
        reason: 'menu 6 "Main menu" was edited after it was inlined; refresh',
      })
      expect(header?.refreshMenus).toEqual([6])
      expect(plan.driftCount).toBe(1)
      expect(plan.openMenus).toEqual([])
    })

    it('leaves an equal-basis item in step, and the menu open, when its database copy has no menu ref', async () => {
      const plan = await buildPlan({
        environment: 'local',
        themeDir: themeDir({ 'parts/header.html': 'inlined header' }),
        snapshot: {
          ...snap(),
          templates: [item('wp_template_part', 'header', 'inlined header', '2026-08-01T00:00:00Z')],
        },
        manifest: menuManifest(H_OLD),
        committedAt,
        only: ['parts'],
      })
      const header = plan.items.find((i) => i.key === 'part:header')
      expect(header?.classification).toMatchObject({ status: 'in-step', basis: 'equal' })
      expect(header?.refreshMenus).toBeUndefined()
      expect(plan.driftCount).toBe(0)
      expect(plan.openMenus).toEqual([
        { id: 6, title: 'Main menu', inlinedInto: ['parts/header.html'] },
      ])
    })

    it('makes a changed file whose inlined menu was edited a conflict, and keeps the menu open', async () => {
      const plan = await buildPlan({
        environment: 'local',
        themeDir: themeDir({ 'parts/header.html': 'header file, changed after the bake' }),
        snapshot: snap(),
        manifest: menuManifest(H_OLD),
        committedAt,
        only: ['parts'],
      })
      const header = plan.items.find((i) => i.key === 'part:header')
      expect(header?.classification).toEqual({
        status: 'conflict',
        basis: 'manifest',
        suggested: false,
        reason:
          'file changed since last bake and menu 6 "Main menu" was edited after it was inlined',
      })
      expect(header?.refreshMenus).toBeUndefined()
      expect(plan.openMenus).toEqual([
        { id: 6, title: 'Main menu', inlinedInto: ['parts/header.html'] },
      ])
    })

    it('stays in step when the menu is unchanged', async () => {
      const plan = await run(menuManifest(sha256(normalise('new menu'))))
      const header = plan.items.find((i) => i.key === 'part:header')
      expect(header?.classification.status).toBe('in-step')
      expect(header?.refreshMenus).toBeUndefined()
      expect(plan.driftCount).toBe(0)
    })
  })

  it('rescans files with open flags and reports what is still site-specific, by file line', async () => {
    const header = [
      '<!-- wp:group -->',
      '<!-- wp:navigation {"ref":12} /-->',
      '<!-- wp:image {"id":4} -->',
      '<figure class="wp-block-image"><img src="https://example.com/wp-content/uploads/a.png" alt=""/></figure>',
      '<!-- /wp:image -->',
    ].join('\n')
    const dir = themeDir({
      'parts/header.html': header,
      'parts/footer.html': '<a href="https://example.com/x/">x</a>',
    })
    const withFlags = (openFlags: BakeManifest['environments'][string]['openFlags']) =>
      ({
        version: 1,
        environments: { local: { items: {}, menus: {}, pendingClear: [], openFlags } },
      }) as BakeManifest
    const flagged = withFlags([
      { key: 'part:header', kind: 'menu', line: 1, detail: 'menu 12 not found on the site' },
      { key: 'template:page', kind: 'site-url', line: 4 }, // older entry without detail; since fixed
    ])
    const plan = await buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot,
      manifest: flagged,
      committedAt,
    })
    expect(plan.openFlags).toEqual([
      { key: 'part:header', file: 'parts/header.html', kind: 'menu', line: 2, detail: 'menu 12' },
      { key: 'part:header', file: 'parts/header.html', kind: 'image', line: 3, detail: 'image 4' },
    ])
    const without = await buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot,
      manifest: withFlags([]),
      committedAt,
    })
    expect(without.openFlags).toEqual([])
    expect(plan.driftCount).toBe(without.driftCount)
    expect(formatPlanText(plan)).toContain(
      'Open flags (still site-specific in the theme):\n  parts/header.html line 2: menu menu 12'
    )
  })

  describe('after the database copy is cleared', () => {
    const upload = '<img src="https://example.com/wp-content/uploads/a.png" alt=""/>'
    const manifestWith = (extra: Partial<BakeManifest['environments'][string]>): BakeManifest => ({
      version: 1,
      environments: {
        local: {
          items: {},
          menus: {},
          pendingClear: [],
          openFlags: [{ key: 'part:sidebar', kind: 'uploads', line: 1, detail: 'a' }],
          ...extra,
        },
      },
    })
    const plan = (dir: string, manifest: BakeManifest, only?: Array<'templates' | 'parts'>) =>
      buildPlan({ environment: 'local', themeDir: dir, snapshot, manifest, committedAt, only })

    it('keeps listing flags for a file whose item is no longer on the site', async () => {
      const result = await plan(themeDir({ 'parts/sidebar.html': upload }), manifestWith({}))
      expect(result.openFlags).toEqual([
        {
          key: 'part:sidebar',
          file: 'parts/sidebar.html',
          kind: 'uploads-url',
          line: 1,
          detail: expect.any(String),
        },
      ])
    })

    it('lists nothing when the file is gone, and respects --only', async () => {
      expect((await plan(themeDir(), manifestWith({}))).openFlags).toEqual([])
      const dir = themeDir({ 'parts/sidebar.html': upload })
      expect((await plan(dir, manifestWith({}), ['templates'])).openFlags).toEqual([])
    })

    it('ignores a manifest key with an unsafe slug without reading outside the theme', async () => {
      const dir = themeDir()
      const outside = path.join(dir, '..', 'x.html')
      fs.outputFileSync(outside, upload)
      try {
        const manifest = manifestWith({
          openFlags: [{ key: 'part:../../x', kind: 'uploads-url', line: 1, detail: 'a' }],
          menus: { '6': { hash: 'stale', inlinedInto: ['parts/../../x.html'] } },
        })
        const result = await plan(dir, manifest)
        expect(result.openFlags).toEqual([])
        expect(result.openMenus).toHaveLength(1)
      } finally {
        fs.removeSync(outside)
      }
    })

    it('drops a menu whose only inlined file was cleared, keeps one still pending', async () => {
      const menus = { '6': { hash: 'stale', inlinedInto: ['parts/sidebar.html'] } }
      const dir = themeDir({ 'parts/sidebar.html': upload })
      expect((await plan(dir, manifestWith({ menus }))).openMenus).toEqual([])
      const pending = manifestWith({ menus, pendingClear: [{ key: 'part:sidebar', dbHash: 'h' }] })
      expect((await plan(dir, pending)).openMenus).toHaveLength(1)
    })
  })

  it('lists URLs in the Global Styles record as flags, and rescans theme.json for open styles flags', async () => {
    const bg = 'https://example.com/wp-content/uploads/2026/01/bg.jpg'
    const record = JSON.stringify({
      styles: {
        background: { backgroundImage: { url: bg } },
        css: '@import url(https://cdn.example.net/x.css);',
      },
    })
    const withRecord: SiteSnapshot = {
      ...snapshot,
      templates: [],
      globalStyles: { content: record, modifiedGmt: '2026-11-20T12:00:00Z' },
    }
    const themeJsonWith = (url: string) =>
      JSON.stringify(
        {
          $schema: 'https://schemas.wp.org/trunk/theme.json',
          version: 3,
          styles: { background: { backgroundImage: { url } } },
        },
        null,
        2
      )
    const plan = await buildPlan({
      environment: 'local',
      themeDir: themeDir({ 'theme.json': '{"version":3}' }),
      snapshot: withRecord,
      manifest: null,
      committedAt,
    })
    const styles = plan.items.find((i) => i.key === 'styles')!
    expect(styles.references.map((r) => [r.kind, r.detail])).toEqual([
      ['uploads-url', bg],
      ['remote-url', 'https://cdn.example.net/x.css'],
    ])
    expect(formatPlanText(plan)).toContain(`⚑ uploads URL ${bg} (line 1)`)
    expect(formatPlanText(plan)).toContain('⚑ remote URL https://cdn.example.net/x.css (line 1)')

    const flagged = {
      version: 1,
      environments: {
        local: {
          items: {},
          menus: {},
          pendingClear: [],
          openFlags: [{ key: 'styles', kind: 'uploads-url', line: 1, detail: bg }],
        },
      },
    } as BakeManifest
    const open = await buildPlan({
      environment: 'local',
      themeDir: themeDir({ 'theme.json': themeJsonWith(bg) }),
      snapshot: { ...withRecord, globalStyles: null },
      manifest: flagged,
      committedAt,
    })
    // The theme.json $schema URL is not a style value, so it is never flagged.
    expect(open.openFlags).toEqual([
      { key: 'styles', file: 'theme.json', kind: 'uploads-url', line: 7, detail: bg },
    ])
    const fixed = await buildPlan({
      environment: 'local',
      themeDir: themeDir({ 'theme.json': themeJsonWith('/assets/images/bg.jpg') }),
      snapshot: { ...withRecord, globalStyles: null },
      manifest: flagged,
      committedAt,
    })
    expect(fixed.openFlags).toEqual([])
  })

  it('reports the style variation, the fonts to copy and the unused fonts, outside the drift count', async () => {
    const lora = {
      slug: 'lora',
      name: 'Lora',
      fontFamily: 'Lora, serif',
      faces: [
        {
          fontWeight: '400',
          fontStyle: 'normal',
          src: 'https://example.com/wp-content/uploads/fonts/lora-400.woff2',
          file: 'lora-400.woff2',
        },
      ],
    }
    const mono = { ...lora, slug: 'mono', name: 'Mono', fontFamily: 'monospace', faces: [] }
    const plan = await buildPlan({
      environment: 'local',
      themeDir: themeDir({
        'templates/index.html':
          '<!-- wp:paragraph {"fontFamily":"lora"} --><p>x</p><!-- /wp:paragraph -->',
        'theme.json': '{"version":3}',
      }),
      snapshot: { ...snapshot, styleVariation: 'Midnight', fonts: [lora, mono] },
      manifest: null,
      committedAt,
    })
    expect(plan.styleVariation).toBe('Midnight')
    expect(plan.fonts).toEqual({ needed: ['assets/fonts/lora-400.woff2'], unused: ['mono'] })
    expect(plan.driftCount).toBe(6)
    const text = formatPlanText(plan)
    expect(text).toContain('style variation "Midnight" was active')
    expect(text).toContain('Fonts to copy:\n  assets/fonts/lora-400.woff2')
  })
})
