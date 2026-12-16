import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import { checkPendingClears, runClear } from '../clear'
import { buildClearCode, CLEAR_END_MARKER, CLEAR_START_MARKER } from '../clear-script'
import type { ClearCandidate } from '../clear-script'
import { BakeError } from '../errors'
import { normalise, sha256 } from '../hash'
import { clearedManifest } from '../manifest'
import type { BakeManifest } from '../manifest'
import { buildPlan } from '../plan'
import type { BakePlan } from '../plan'
import type { SiteSnapshot } from '../reader'
import { stylesDbHash, userStyles } from '../styles'
import type { BakeEnvironment } from '../environment'
import { committedAt, snapshot, themeDir as makeThemeDir } from './fixtures/snapshot'
import { STYLES_THEME_JSON, fontBytes, stylesSnapshot } from './fixtures/bake'
import { fontNeeds, themeBlockFiles } from '../font-needs'
import { prepareBake } from '../prepare'
import type { Resolution } from '../prepare'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))

const STYLES_DB = JSON.stringify({
  version: 3,
  isGlobalStylesUserThemeJSON: true,
  styles: { color: { background: '#101010' } },
})
// theme.json after a styles bake: it holds everything in the record.
const THEME_JSON = JSON.stringify({
  version: 3,
  settings: {},
  styles: { color: { background: '#101010' } },
})
const BARE_THEME_JSON = JSON.stringify({ version: 3, settings: {}, styles: {} })
const stylesHash = stylesDbHash(userStyles(STYLES_DB)!)
const hashOf = (content: string) => sha256(normalise(content))

const snap: SiteSnapshot = {
  ...snapshot,
  globalStyles: { content: STYLES_DB, modifiedGmt: '2026-09-01T08:00:00Z' },
}

const manifestWith = (pendingClear: Array<{ key: string; dbHash: string }>): BakeManifest => ({
  version: 1,
  environments: {
    local: { items: {}, menus: {}, pendingClear, openFlags: [] },
  },
})

async function check(
  pendingClear: Array<{ key: string; dbHash: string }>,
  options: {
    snapshot?: SiteSnapshot
    files?: Record<string, string>
    remove?: string[]
    plan?: (plan: BakePlan) => BakePlan
    manifest?: (manifest: BakeManifest) => BakeManifest
  } = {}
) {
  const dir = makeThemeDir(dirs, { 'theme.json': THEME_JSON, ...options.files })
  for (const rel of options.remove ?? []) fs.removeSync(path.join(dir, rel))
  const site = options.snapshot ?? snap
  const base = manifestWith(pendingClear)
  const manifest = options.manifest ? options.manifest(base) : base
  let plan = await buildPlan({
    environment: 'local',
    themeDir: makeThemeDir(dirs, { 'theme.json': THEME_JSON }),
    snapshot: site,
    manifest,
    committedAt,
  })
  if (options.plan) plan = options.plan(plan)
  return checkPendingClears({ environment: 'local', themeDir: dir, snapshot: site, manifest, plan })
}

describe('checkPendingClears', () => {
  it('readies an unchanged template and an unchanged styles record', async () => {
    const result = await check([
      { key: 'template:single', dbHash: hashOf('single db') },
      { key: 'styles', dbHash: stylesHash },
    ])
    expect(result).toEqual({
      ready: [
        {
          key: 'template:single',
          type: 'wp_template',
          slug: 'single',
          modifiedGmt: '2026-08-09T12:00:00Z',
          contentHash: sha256('single db'),
          title: 'single',
        },
        {
          key: 'styles',
          type: 'wp_global_styles',
          slug: null,
          modifiedGmt: '2026-09-01T08:00:00Z',
          // The record's raw content, as the PHP hashes post_content.
          contentHash: sha256(STYLES_DB),
          title: 'Global Styles',
        },
      ],
      skipped: [],
      gone: [],
    })
  })

  it('readies a part with its part type', async () => {
    const result = await check([{ key: 'part:footer', dbHash: hashOf('footer db') }])
    expect(result.ready).toEqual([
      {
        key: 'part:footer',
        type: 'wp_template_part',
        slug: 'footer',
        modifiedGmt: '2026-11-20T12:00:00Z',
        contentHash: sha256('footer db'),
        title: 'footer',
      },
    ])
  })

  it('skips and drops a key with no database copy any more', async () => {
    const result = await check(
      [
        { key: 'template:old-landing', dbHash: hashOf('x') },
        // A part of the same slug as a template is a different item.
        { key: 'part:single', dbHash: hashOf('single db') },
        { key: 'styles', dbHash: stylesHash },
      ],
      { snapshot: { ...snap, globalStyles: null } }
    )
    expect(result.ready).toEqual([])
    expect(result.skipped).toEqual([
      { key: 'template:old-landing', reason: 'not on the site' },
      { key: 'part:single', reason: 'not on the site' },
      { key: 'styles', reason: 'not on the site' },
    ])
    expect(result.gone).toEqual(['template:old-landing', 'part:single', 'styles'])
  })

  it('treats a styles record that is already reset as gone', async () => {
    const result = await check([{ key: 'styles', dbHash: stylesHash }], {
      snapshot: {
        ...snap,
        globalStyles: {
          content: '{"version":3,"isGlobalStylesUserThemeJSON":true}',
          modifiedGmt: '2026-12-01T00:00:00Z',
        },
      },
    })
    expect(result).toEqual({
      ready: [],
      skipped: [{ key: 'styles', reason: 'not on the site' }],
      gone: ['styles'],
    })
  })

  it('skips an item edited on the site since the bake', async () => {
    const result = await check([
      { key: 'template:single', dbHash: hashOf('single db, before the edit') },
      { key: 'styles', dbHash: stylesDbHash({ styles: { color: { text: '#000' } } }) },
    ])
    expect(result.ready).toEqual([])
    expect(result.skipped).toEqual([
      { key: 'template:single', reason: 'edited on the site since the bake' },
      { key: 'styles', reason: 'edited on the site since the bake' },
    ])
    expect(result.gone).toEqual([])
  })

  it('skips an item whose inlined menu needs a refresh first', async () => {
    const result = await check(
      [{ key: 'part:header', dbHash: hashOf(snap.templates[1].content) }],
      {
        plan: (plan) => ({
          ...plan,
          items: plan.items.map((i) => (i.key === 'part:header' ? { ...i, refreshMenus: [6] } : i)),
        }),
      }
    )
    expect(result.ready).toEqual([])
    expect(result.skipped).toEqual([
      {
        key: 'part:header',
        reason: 'menu 6 was edited after it was inlined; run stratawp bake to refresh it first',
      },
    ])
  })

  it('skips a queued file whose inlined menu was edited after the file changed, and the plan keeps the menu', async () => {
    // parts/header.html was baked with menu 6 inlined and queued; the developer then changed the
    // file, and the menu was edited on the site.
    const header = snap.templates.find((t) => t.slug === 'header')!
    const result = await check([{ key: 'part:header', dbHash: hashOf(header.content) }], {
      manifest: (m) => ({
        ...m,
        environments: {
          local: {
            ...m.environments.local,
            items: {
              'part:header': {
                dbHash: hashOf(header.content),
                fileHash: hashOf('header file as baked'),
                bakedAt: '2026-12-01T00:00:00Z',
                resolution: 'bake',
              },
            },
            menus: {
              '6': { hash: hashOf('menu 6 as inlined'), inlinedInto: ['parts/header.html'] },
            },
          },
        },
      }),
      plan: (plan) => {
        const item = plan.items.find((i) => i.key === 'part:header')!
        expect(item.classification.status).toBe('conflict')
        expect(item.refreshMenus).toBeUndefined()
        expect(plan.openMenus).toEqual([
          { id: 6, title: 'Main menu', inlinedInto: ['parts/header.html'] },
        ])
        return plan
      },
    })
    expect(result.ready).toEqual([])
    expect(result.skipped).toEqual([
      {
        key: 'part:header',
        reason:
          'menu 6 was edited after it was inlined and the file has changed since the bake; resolve it with stratawp bake first',
      },
    ])
    expect(result.gone).toEqual([])
  })

  it('skips a queued file in an open menu whatever its status', async () => {
    const header = snap.templates.find((t) => t.slug === 'header')!
    const result = await check([{ key: 'part:header', dbHash: hashOf(header.content) }], {
      plan: (plan) => ({
        ...plan,
        items: plan.items.map((i) =>
          i.key === 'part:header'
            ? {
                ...i,
                classification: {
                  status: 'bake',
                  basis: 'manifest',
                  suggested: false,
                  reason: 'database changed since last bake',
                },
              }
            : i
        ),
        openMenus: [{ id: 6, title: 'Main menu', inlinedInto: ['parts/header.html'] }],
      }),
    })
    expect(result.ready).toEqual([])
    expect(result.skipped.map((s) => s.reason)).toEqual([
      'menu 6 was edited after it was inlined and the file has changed since the bake; resolve it with stratawp bake first',
    ])
  })

  it('readies a file listed for an open menu its database copy does not use', async () => {
    const result = await check([{ key: 'template:single', dbHash: hashOf('single db') }], {
      plan: (plan) => ({
        ...plan,
        openMenus: [{ id: 6, title: 'Main menu', inlinedInto: ['templates/single.html'] }],
      }),
    })
    expect(result.ready.map((c) => c.key)).toEqual(['template:single'])
  })

  it("skips styles when theme.json doesn't hold the record", async () => {
    const result = await check([{ key: 'styles', dbHash: stylesHash }], {
      files: { 'theme.json': BARE_THEME_JSON },
    })
    expect(result.ready).toEqual([])
    expect(result.skipped).toEqual([
      {
        key: 'styles',
        reason:
          "the theme.json doesn't hold everything in the site's Global Styles yet; run stratawp bake to finish it",
      },
    ])
    expect(result.gone).toEqual([])
  })

  it('skips styles whose record changes WordPress default presets', async () => {
    const content = JSON.stringify({
      version: 3,
      isGlobalStylesUserThemeJSON: true,
      settings: {
        color: { palette: { default: [{ slug: 'black', color: '#010101', name: 'Black' }] } },
      },
    })
    const result = await check([{ key: 'styles', dbHash: stylesDbHash(userStyles(content)!) }], {
      snapshot: { ...snap, globalStyles: { content, modifiedGmt: '2026-09-01T08:00:00Z' } },
    })
    expect(result.ready).toEqual([])
    expect(result.skipped).toEqual([
      {
        key: 'styles',
        reason:
          "the site's Global Styles change settings.color.palette.default, which theme.json cannot hold; " +
          'resetting would lose them (remove them in the Site Editor if they are no longer wanted, then run stratawp bake)',
      },
    ])
  })

  it('readies styles the user resolved to clear, whatever theme.json holds', async () => {
    const result = await check([{ key: 'styles', dbHash: stylesHash }], {
      files: { 'theme.json': BARE_THEME_JSON },
      manifest: (m) => ({
        ...m,
        environments: {
          local: {
            ...m.environments.local,
            items: {
              styles: {
                dbHash: stylesHash,
                fileHash: null,
                bakedAt: '2026-12-01T00:00:00Z',
                resolution: 'clear',
              },
            },
          },
        },
      }),
    })
    expect(result.ready.map((c) => c.key)).toEqual(['styles'])
  })

  it('skips a key whose theme file is missing', async () => {
    const result = await check(
      [
        { key: 'template:single', dbHash: hashOf('single db') },
        { key: 'styles', dbHash: stylesHash },
      ],
      { remove: ['templates/single.html', 'theme.json'] }
    )
    expect(result.ready).toEqual([])
    expect(result.skipped).toEqual([
      { key: 'template:single', reason: 'no theme file' },
      { key: 'styles', reason: 'no theme file' },
    ])
    expect(result.gone).toEqual([])
  })

  it('skips everything when the snapshot is of another theme than the plan', async () => {
    const result = await check([{ key: 'template:single', dbHash: hashOf('single db') }], {
      plan: (plan) => ({ ...plan, theme: 'old-theme' }),
    })
    expect(result).toEqual({
      ready: [],
      skipped: [{ key: 'template:single', reason: 'other theme' }],
      gone: [],
    })
  })

  it('never readies a key it cannot map to a theme file', async () => {
    const result = await check([
      { key: 'template:../functions', dbHash: hashOf('x') },
      { key: 'menu:6', dbHash: hashOf('x') },
    ])
    expect(result.ready).toEqual([])
    expect(result.skipped).toEqual([
      { key: 'template:../functions', reason: 'not a key bake can clear' },
      { key: 'menu:6', reason: 'not a key bake can clear' },
    ])
    expect(result.gone).toEqual([])
  })

  it('hashes the raw content, not the normalised one, so the PHP can compare post_content', async () => {
    const raw = 'single db  \r\n'
    const result = await check([{ key: 'template:single', dbHash: hashOf(raw) }], {
      snapshot: {
        ...snap,
        templates: snap.templates.map((t) => (t.slug === 'single' ? { ...t, content: raw } : t)),
      },
    })
    expect(result.ready.map((c) => c.contentHash)).toEqual([sha256(raw)])
  })

  it('returns nothing when the environment has no pending clears', async () => {
    const result = await checkPendingClears({
      environment: 'production',
      themeDir: makeThemeDir(dirs),
      snapshot: snap,
      manifest: manifestWith([{ key: 'template:single', dbHash: hashOf('single db') }]),
      plan: { theme: snap.theme, items: [] } as unknown as BakePlan,
    })
    expect(result).toEqual({ ready: [], skipped: [], gone: [] })
  })
})

describe('checkPendingClears against the file hash bake recorded', () => {
  const single = { key: 'template:single', dbHash: hashOf('single db') }
  const FILE_CHANGED =
    'the theme file changed since the bake; run stratawp bake again before clearing'

  /** The manifest with `items` recorded for the local environment. */
  const withItems =
    (items: BakeManifest['environments'][string]['items']) =>
    (m: BakeManifest): BakeManifest => ({
      ...m,
      environments: { local: { ...m.environments.local, items } },
    })
  const recorded = (fileHash: string | null, resolution: 'bake' | 'clear' = 'bake') => ({
    dbHash: hashOf('single db'),
    fileHash,
    bakedAt: '2026-12-01T00:00:00Z',
    resolution,
  })

  it('readies a file that still matches the hash bake recorded', async () => {
    const result = await check([single], {
      files: { 'templates/single.html': 'single db' },
      manifest: withItems({ 'template:single': recorded(hashOf('single db')) }),
    })
    expect(result.skipped).toEqual([])
    expect(result.ready.map((c) => c.key)).toEqual(['template:single'])
  })

  it('compares the file the way bake hashed it, so line endings and trailing spaces do not count', async () => {
    const result = await check([single], {
      files: { 'templates/single.html': 'single db  \r\n\r\n' },
      manifest: withItems({ 'template:single': recorded(hashOf('single db')) }),
    })
    expect(result.ready.map((c) => c.key)).toEqual(['template:single'])
  })

  it('skips a file changed since the bake and keeps it queued', async () => {
    const pending = [single, { key: 'part:footer', dbHash: hashOf('footer db') }]
    const result = await check(pending, {
      files: {
        'templates/single.html': 'single db, then reverted by a merge',
        'parts/footer.html': 'footer db',
      },
      manifest: withItems({
        'template:single': recorded(hashOf('single db')),
        'part:footer': { ...recorded(hashOf('footer db')), dbHash: hashOf('footer db') },
      }),
    })
    expect(result.ready.map((c) => c.key)).toEqual(['part:footer'])
    expect(result.skipped).toEqual([{ key: 'template:single', reason: FILE_CHANGED }])
    expect(result.gone).toEqual([])
    // bake:clear and deploy drop only the cleared and gone keys, so the skipped one stays queued.
    const after = clearedManifest(manifestWith(pending), 'local', ['part:footer', ...result.gone])
    expect(after.environments.local.pendingClear).toEqual([single])
  })

  it('skips a file changed since a clear decision too', async () => {
    // The user kept the file over the database copy; the file then changed again.
    const result = await check([single], {
      files: { 'templates/single.html': 'single file, edited after the bake' },
      manifest: withItems({ 'template:single': recorded(hashOf('single file'), 'clear') }),
    })
    expect(result.skipped).toEqual([{ key: 'template:single', reason: FILE_CHANGED }])
  })

  it('clears as before when the manifest has no file hash for the key', async () => {
    const noItem = await check([single], {
      files: { 'templates/single.html': 'anything at all' },
    })
    expect(noItem.ready.map((c) => c.key)).toEqual(['template:single'])
    const nullHash = await check([single], {
      files: { 'templates/single.html': 'anything at all' },
      manifest: withItems({ 'template:single': recorded(null) }),
    })
    expect(nullHash.ready.map((c) => c.key)).toEqual(['template:single'])
  })

  it('reports a missing file as a missing file, not as a changed one', async () => {
    const result = await check([single], {
      remove: ['templates/single.html'],
      manifest: withItems({ 'template:single': recorded(hashOf('single db')) }),
    })
    expect(result.skipped).toEqual([{ key: 'template:single', reason: 'no theme file' }])
  })

  it('checks Global Styles by what theme.json holds, not by its hash', async () => {
    const styles = (fileHash: string) => ({
      styles: {
        dbHash: stylesHash,
        fileHash,
        bakedAt: '2026-12-01T00:00:00Z',
        resolution: 'bake' as const,
      },
    })
    // theme.json gained a value after the bake but still holds the record: nothing is lost.
    const grown = JSON.stringify({
      version: 3,
      settings: { color: { palette: [{ slug: 'accent', color: '#ff0000', name: 'Accent' }] } },
      styles: { color: { background: '#101010' } },
    })
    const ready = await check([{ key: 'styles', dbHash: stylesHash }], {
      files: { 'theme.json': grown },
      manifest: withItems(styles('hash of theme.json as baked')),
    })
    expect(ready.skipped).toEqual([])
    expect(ready.ready.map((c) => c.key)).toEqual(['styles'])
    // theme.json lost the record's value: reported once, by the theme.json check.
    const lost = await check([{ key: 'styles', dbHash: stylesHash }], {
      files: { 'theme.json': BARE_THEME_JSON },
      manifest: withItems(styles('hash of theme.json as baked')),
    })
    expect(lost.ready).toEqual([])
    expect(lost.skipped).toEqual([
      {
        key: 'styles',
        reason:
          "the theme.json doesn't hold everything in the site's Global Styles yet; run stratawp bake to finish it",
      },
    ])
  })
})

describe('checkPendingClears after a real template bake', () => {
  const NOW = '2026-12-13T10:00:00Z'

  /** Bakes or clears template:single into a theme folder and returns the folder and manifest. */
  async function bake(dir: string, manifest: BakeManifest | null, resolution: Resolution) {
    const plan = await buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot: snap,
      manifest,
      committedAt,
      only: ['templates'],
    })
    const out = prepareBake({
      plan,
      snapshot: snap,
      themeJson: THEME_JSON,
      files: new Map([
        ['templates/single.html', fs.readFileSync(path.join(dir, 'templates/single.html'), 'utf8')],
      ]),
      manifest,
      decisions: new Map<string, Resolution>([['template:single', resolution]]),
      fonts: {
        plan: { families: [], copies: [], unused: [], flags: [], themeSources: [], used: [] },
        bytes: new Map(),
      },
      existingFonts: new Map(),
      now: NOW,
    })
    for (const w of out.writes) fs.outputFileSync(path.join(dir, w.relPath), w.content)
    return out.manifest
  }

  async function clearCheck(dir: string, manifest: BakeManifest) {
    const plan = await buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot: snap,
      manifest,
      committedAt,
    })
    return checkPendingClears({
      environment: 'local',
      themeDir: dir,
      snapshot: snap,
      manifest,
      plan,
    })
  }

  it('readies the baked file, skips it once edited, and readies it again after bake re-records it', async () => {
    const dir = makeThemeDir(dirs, { 'theme.json': THEME_JSON })
    const baked = await bake(dir, null, 'bake')
    expect((await clearCheck(dir, baked)).ready.map((c) => c.key)).toContain('template:single')

    fs.outputFileSync(path.join(dir, 'templates/single.html'), 'single, edited after the bake')
    const edited = await clearCheck(dir, baked)
    expect(edited.ready.map((c) => c.key)).not.toContain('template:single')
    expect(edited.skipped).toContainEqual({
      key: 'template:single',
      reason: 'the theme file changed since the bake; run stratawp bake again before clearing',
    })

    // bake sees the file change, and keeping the file records its new hash.
    const again = await bake(dir, baked, 'clear')
    expect((await clearCheck(dir, again)).ready.map((c) => c.key)).toContain('template:single')
  })
})

describe('checkPendingClears after a real styles bake', () => {
  const NOW = '2026-12-13T10:00:00Z'

  /** Bakes the styles fixture into a theme folder (fonts fetched as `bytes` says), then checks. */
  async function bakeThenCheck(bytes: Record<string, Buffer | Error> = {}) {
    const dir = makeThemeDir(dirs, { 'theme.json': STYLES_THEME_JSON })
    const plan = await buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot: stylesSnapshot,
      manifest: null,
      committedAt,
    })
    const decisions = new Map<string, Resolution>([['styles', 'bake']])
    const fontPlan = fontNeeds({
      plan,
      snapshot: stylesSnapshot,
      decisions,
      files: await themeBlockFiles(dir),
      themeJson: STYLES_THEME_JSON,
    })
    const fetched = new Map<string, Buffer | Error>(
      fontPlan.copies.map((c) => [
        c.relPath,
        bytes[c.relPath] ?? fontBytes(path.basename(c.relPath)),
      ])
    )
    const out = prepareBake({
      plan,
      snapshot: stylesSnapshot,
      themeJson: STYLES_THEME_JSON,
      files: new Map(),
      manifest: null,
      decisions,
      fonts: { plan: fontPlan, bytes: fetched },
      existingFonts: new Map(),
      now: NOW,
    })
    for (const w of out.writes) fs.outputFileSync(path.join(dir, w.relPath), w.content)
    const after = await buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot: stylesSnapshot,
      manifest: out.manifest,
      committedAt,
    })
    return checkPendingClears({
      environment: 'local',
      themeDir: dir,
      snapshot: stylesSnapshot,
      manifest: out.manifest,
      plan: after,
    })
  }

  it('readies the reset once theme.json and the font files hold the record', async () => {
    const result = await bakeThenCheck()
    expect(result.skipped).toEqual([])
    expect(result.ready.map((c) => c.key)).toEqual(['styles'])
  })

  it('skips the reset when a font family could not be copied', async () => {
    const result = await bakeThenCheck({
      'assets/fonts/inter-700.woff2': new Error('the download failed'),
    })
    expect(result.ready).toEqual([])
    expect(result.skipped).toEqual([
      {
        key: 'styles',
        reason:
          "the theme.json doesn't hold everything in the site's Global Styles yet; run stratawp bake to finish it (font inter)",
      },
    ])
  })
})

describe('runClear', () => {
  const env: BakeEnvironment = { name: 'local', kind: 'local', wpCli: ['wp'] }
  const single: ClearCandidate = {
    key: 'template:single',
    type: 'wp_template',
    slug: 'single',
    modifiedGmt: '2026-08-09T12:00:00Z',
    contentHash: sha256('single db'),
    title: 'single',
  }
  const styles: ClearCandidate = {
    key: 'styles',
    type: 'wp_global_styles',
    slug: null,
    modifiedGmt: '2026-09-01T08:00:00Z',
    contentHash: sha256(STYLES_DB),
    title: 'Global Styles',
  }
  const wrap = (data: unknown) =>
    `Notice: a plugin said hi\n${CLEAR_START_MARKER}${JSON.stringify(data)}${CLEAR_END_MARKER}`

  it('runs the clear script and parses the result between the markers', async () => {
    const exec = vi.fn(async () =>
      wrap({
        cleared: [
          { key: 'template:single', postId: 41, action: 'trashed' },
          { key: 'styles', postId: 7, action: 'reset' },
        ],
        failed: [],
      })
    )
    const result = await runClear(env, 'example-theme', [single, styles], { exec })
    expect(exec).toHaveBeenCalledWith(
      'wp',
      ['eval', buildClearCode('example-theme', [single, styles])],
      undefined
    )
    expect(result).toEqual({
      cleared: [
        { key: 'template:single', postId: 41, action: 'trashed' },
        { key: 'styles', postId: 7, action: 'reset' },
      ],
      failed: [],
    })
  })

  it('passes the failures the site reports through', async () => {
    const exec = vi.fn(async () =>
      wrap({ cleared: [], failed: [{ key: 'template:single', reason: 'other theme' }] })
    )
    expect(await runClear(env, 'example-theme', [single], { exec })).toEqual({
      cleared: [],
      failed: [{ key: 'template:single', reason: 'other theme' }],
    })
  })

  it('reports a candidate the site returned nothing for as failed', async () => {
    const exec = vi.fn(async () =>
      wrap({ cleared: [{ key: 'styles', postId: 7, action: 'reset' }], failed: [] })
    )
    expect(await runClear(env, 'example-theme', [single, styles], { exec })).toEqual({
      cleared: [{ key: 'styles', postId: 7, action: 'reset' }],
      failed: [{ key: 'template:single', reason: 'the site returned no result for it' }],
    })
  })

  it('does not run anything for no candidates', async () => {
    const exec = vi.fn(async () => '')
    expect(await runClear(env, 'example-theme', [], { exec })).toEqual({ cleared: [], failed: [] })
    expect(exec).not.toHaveBeenCalled()
  })

  it('throws a BakeError when the markers are missing', async () => {
    const exec = vi.fn(async () => 'Error: something broke')
    await expect(runClear(env, 'example-theme', [single], { exec })).rejects.toThrow(BakeError)
    await expect(runClear(env, 'example-theme', [single], { exec })).rejects.toThrow(
      'Environment "local" returned no clear result.'
    )
  })

  it('throws a BakeError on output that is not valid JSON or has the wrong shape', async () => {
    const bad = [
      `${CLEAR_START_MARKER}{nope${CLEAR_END_MARKER}`,
      wrap({ error: 'invalid input', cleared: [], failed: [] }),
      wrap({ cleared: {}, failed: [] }),
      wrap({ cleared: [{ key: 'template:other', postId: 3, action: 'trashed' }], failed: [] }),
      wrap({ cleared: [{ key: 'template:single', postId: 0, action: 'trashed' }], failed: [] }),
      wrap({ cleared: [{ key: 'template:single', postId: '41', action: 'trashed' }], failed: [] }),
      wrap({ cleared: [{ key: 'template:single', postId: 41, action: 'reset' }], failed: [] }),
      wrap({
        cleared: [{ key: 'template:single', postId: 41, action: 'trashed' }],
        failed: [{ key: 'template:single', reason: 'x' }],
      }),
      wrap({ cleared: [], failed: [{ key: 'template:single' }] }),
    ]
    for (const stdout of bad) {
      const exec = vi.fn(async () => stdout)
      await expect(runClear(env, 'example-theme', [single], { exec }), stdout).rejects.toThrow(
        BakeError
      )
    }
  })

  it('says some items may already be in the trash when the clear fails after it started', async () => {
    const failures = [
      vi.fn(async () => 'Error: something broke'),
      vi.fn(async () => {
        throw Object.assign(new Error('timed out'), { timedOut: true })
      }),
      vi.fn(async () => {
        throw Object.assign(new Error('exit 1'), { stderr: 'PHP Fatal error' })
      }),
    ]
    for (const exec of failures) {
      const error = await runClear(env, 'example-theme', [single], { exec }).catch((e) => e)
      expect(error).toBeInstanceOf(BakeError)
      expect(error.message).toMatch(/Some items may already be in the trash/)
      expect(error.message).toContain(
        'wp post list --post_type=wp_template,wp_template_part --post_status=trash'
      )
      // Clear wording, never the reader's.
      expect(error.message).not.toMatch(/Could not read|Reading environment/)
    }
    const timedOut = await runClear(env, 'example-theme', [single], {
      exec: failures[1],
    }).catch((e) => e)
    expect(timedOut.message).toMatch(/^Clearing environment "local" timed out after 120 s\./)
    const fatal = await runClear(env, 'example-theme', [single], { exec: failures[2] }).catch(
      (e) => e
    )
    expect(fatal.message).toMatch(/^Could not clear environment "local": PHP Fatal error/)
  })

  it('refuses candidates that fail validation before running anything', async () => {
    const exec = vi.fn(async () => '')
    await expect(
      runClear(env, 'example-theme', [{ ...single, slug: '../x', key: 'template:../x' }], { exec })
    ).rejects.toThrow(BakeError)
    expect(exec).not.toHaveBeenCalled()
  })
})

describe('clearedManifest', () => {
  const manifest: BakeManifest = {
    version: 1,
    environments: {
      local: {
        items: {
          'template:single': {
            dbHash: 'a',
            fileHash: 'b',
            bakedAt: '2026-12-01T00:00:00Z',
            resolution: 'clear',
          },
        },
        menus: { '6': { hash: 'm', inlinedInto: ['parts/header.html'] } },
        pendingClear: [
          { key: 'template:single', dbHash: 'a' },
          { key: 'part:header', dbHash: 'h' },
          { key: 'styles', dbHash: 's' },
        ],
        openFlags: [{ key: 'part:header', kind: 'menu', line: 1, detail: 'menu 6' }],
      },
      production: {
        items: {},
        menus: {},
        pendingClear: [{ key: 'template:single', dbHash: 'p' }],
        openFlags: [],
      },
    },
  }

  it('drops only the named keys from this environment’s pendingClear', () => {
    const next = clearedManifest(manifest, 'local', ['template:single', 'styles'])
    expect(next.environments.local.pendingClear).toEqual([{ key: 'part:header', dbHash: 'h' }])
    expect(next.environments.local.items).toEqual(manifest.environments.local.items)
    expect(next.environments.local.menus).toEqual(manifest.environments.local.menus)
    expect(next.environments.local.openFlags).toEqual(manifest.environments.local.openFlags)
    expect(next.environments.production).toEqual(manifest.environments.production)
    // The input is not changed.
    expect(manifest.environments.local.pendingClear).toHaveLength(3)
  })

  it('leaves the manifest as it is for an environment it does not have', () => {
    expect(clearedManifest(manifest, 'staging', ['styles'])).toEqual(manifest)
  })
})
