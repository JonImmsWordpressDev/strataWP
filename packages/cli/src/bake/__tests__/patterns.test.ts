import { afterEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import { checkPendingClears } from '../clear'
import { normalise, sha256 } from '../hash'
import { recordItem } from '../manifest'
import type { BakeManifest } from '../manifest'
import {
  fileBody,
  hasPhpTag,
  patternFileText,
  patternNamespace,
  readPatternFile,
} from '../patterns'
import { buildPlan } from '../plan'
import type { OnlyKind } from '../plan'
import { prepareBake } from '../prepare'
import type { Resolution } from '../prepare'
import type { PatternUse, SiteSnapshot, SyncedPattern } from '../reader'
import { makePortable } from '../transforms'
import { themeFilePath } from '../write'
import { committedAt, item, snapshot, themeDir as makeThemeDir } from './fixtures/snapshot'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))

const NOW = '2026-12-15T10:00:00Z'
const CTA_BODY =
  '<!-- wp:paragraph --><p>Call us at <a href="https://example.com/contact/">contact</a>.</p><!-- /wp:paragraph -->'
const hashOf = (content: string) => sha256(normalise(content))

const cta = (over: Partial<SyncedPattern> = {}): SyncedPattern => ({
  id: 41,
  slug: 'call-to-action',
  title: 'Call to action',
  content: CTA_BODY,
  modifiedGmt: '2026-12-01T09:00:00Z',
  usedBy: [],
  ...over,
})
const use = (over: Partial<PatternUse>): PatternUse => ({
  id: 100,
  type: 'wp_template',
  slug: 'landing',
  ownTheme: true,
  ...over,
})

/** A site with one template, `landing`, that uses the call-to-action pattern by ref. */
const site = (pattern: SyncedPattern = cta({ usedBy: [use({})] })): SiteSnapshot => ({
  ...snapshot,
  templates: [
    item(
      'wp_template',
      'landing',
      `<!-- wp:heading --><h2>Landing</h2><!-- /wp:heading -->\n<!-- wp:block {"ref":${pattern.id}} /-->`,
      '2026-12-01T09:00:00Z'
    ),
  ],
  globalStyles: null,
  syncedPatterns: [pattern],
})

const STYLE_CSS = '/*\nTheme Name: Example\nText Domain: example-domain\n*/\n'

function themeDir(files: Record<string, string> = {}): string {
  return makeThemeDir(dirs, { 'style.css': STYLE_CSS, 'theme.json': '{"version":3}', ...files })
}

describe('pattern files', () => {
  it('writes a header WordPress and theme review read, and reads the body back', () => {
    const text = patternFileText({
      id: 41,
      title: 'Call to action',
      slug: 'example-domain/call-to-action',
      body: CTA_BODY,
    })
    expect(text).toBe(
      [
        '<?php',
        '/**',
        ' * Title: Call to action',
        ' * Slug: example-domain/call-to-action',
        ' * Baked from: wp_block 41',
        ' */',
        '?>',
        CTA_BODY,
        '',
      ].join('\n')
    )
    expect(readPatternFile(text)).toEqual({
      body: `${CTA_BODY}\n`,
      slug: 'example-domain/call-to-action',
      bakedFrom: 41,
    })
    expect(fileBody({ kind: 'pattern' }, text)).toBe(`${CTA_BODY}\n`)
    expect(fileBody({ kind: 'template' }, text)).toBe(text)
  })

  it('keeps a title from ending the comment or the PHP block', () => {
    const text = patternFileText({
      id: 7,
      title: 'Evil */ ?> <?php echo 1;\nsecond line',
      slug: 'ns/evil',
      body: '<p>x</p>',
    })
    expect(text).toContain(' * Title: Evil php echo 1; second line\n')
    expect(text.match(/\*\//g)).toHaveLength(1) // only the header's own close
    expect(text.match(/\?>/g)).toHaveLength(1)
    // An empty title falls back to the slug.
    expect(patternFileText({ id: 7, title: ' */ ', slug: 'ns/evil', body: '' })).toContain(
      ' * Title: evil\n'
    )
  })

  it('reads a hand-written pattern as having no Baked from header', () => {
    const text = '<?php\n/**\n * Title: Hero\n * Slug: ns/hero\n */\n?>\n<p>Hero</p>\n'
    expect(readPatternFile(text)).toMatchObject({ slug: 'ns/hero', bakedFrom: null })
  })

  it('finds a PHP open tag in markup', () => {
    expect(hasPhpTag('<!-- wp:html --><?php echo 1; ?><!-- /wp:html -->')).toBe(true)
    expect(hasPhpTag('<!-- wp:code --><pre>&lt;?php</pre><!-- /wp:code -->')).toBe(false)
  })

  it('namespaces pattern slugs with the text domain, else the theme slug', async () => {
    expect(await patternNamespace(themeDir(), 'example-theme')).toBe('example-domain')
    const bare = makeThemeDir(dirs, {})
    expect(await patternNamespace(bare, 'example-theme')).toBe('example-theme')
  })

  it('puts patterns in patterns/<slug>.php and refuses an unsafe slug', () => {
    expect(themeFilePath('pattern', 'call-to-action')).toBe('patterns/call-to-action.php')
    expect(() => themeFilePath('pattern', '../functions')).toThrow(/Refusing the pattern slug/)
  })
})

describe('makePortable with synced patterns', () => {
  const ctx = (patterns: Map<number, string>) => ({
    homeUrl: 'https://example.com',
    navigation: new Map(),
    patterns,
  })

  it('turns a ref to a pattern in the theme into a wp:pattern block', () => {
    const r = makePortable(
      'a\n<!-- wp:block {"ref":41} /-->\n<!-- wp:block {"ref":42} /-->',
      ctx(new Map([[41, 'example-domain/call-to-action']]))
    )
    expect(r.content).toBe(
      'a\n<!-- wp:pattern {"slug":"example-domain/call-to-action"} /-->\n<!-- wp:block {"ref":42} /-->'
    )
    // The ref left alone is still flagged, on its own line.
    expect(r.flags).toEqual([
      { kind: 'synced-pattern', line: 3, detail: 'pattern 42', fixable: false },
    ])
  })

  it('keeps a ref that carries pattern overrides, flagged', () => {
    const input = '<!-- wp:block {"ref":41,"content":{"Heading":{"content":"Hi"}}} /-->'
    const r = makePortable(input, ctx(new Map([[41, 'example-domain/call-to-action']])))
    expect(r.content).toBe(input)
    expect(r.flags.map((f) => f.kind)).toEqual(['synced-pattern'])
  })
})

describe('buildPlan with synced patterns', () => {
  const plan = (dir: string, snap: SiteSnapshot, only?: OnlyKind[]) =>
    buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot: snap,
      manifest: null,
      only,
      committedAt,
    })

  it('plans a new synced pattern as a bake into patterns/<slug>.php', async () => {
    const p = await plan(themeDir(), site())
    expect(p.items.find((i) => i.kind === 'pattern')).toMatchObject({
      key: 'pattern:call-to-action',
      slug: 'call-to-action',
      file: 'patterns/call-to-action.php',
      classification: { status: 'bake', reason: 'new in the Site Editor' },
    })
    expect(p.patterns).toEqual([
      {
        id: 41,
        key: 'pattern:call-to-action',
        slug: 'example-domain/call-to-action',
        status: 'bake',
      },
    ])
    expect(p.notBaked).toEqual([])
  })

  it('compares the file body only, so a baked file in step is in step', async () => {
    const dir = themeDir({
      'patterns/call-to-action.php': patternFileText({
        id: 41,
        title: 'Old title',
        slug: 'example-domain/call-to-action',
        body: CTA_BODY,
      }),
    })
    const p = await plan(dir, site())
    expect(p.items.find((i) => i.kind === 'pattern')?.classification).toMatchObject({
      status: 'in-step',
      basis: 'equal',
    })
  })

  it('lists patterns but plans no pattern item with only: ["templates"]', async () => {
    const p = await plan(themeDir(), site(), ['templates'])
    expect(p.items.map((i) => i.key)).toEqual(['template:landing'])
    expect(p.patterns.map((x) => x.key)).toEqual(['pattern:call-to-action'])
    const patternsOnly = await plan(themeDir(), site(), ['patterns'])
    expect(patternsOnly.items.map((i) => i.key)).toEqual(['pattern:call-to-action'])
  })

  it('refuses what it cannot bake safely, with the reason', async () => {
    const dir = themeDir({
      // A hand-written pattern under the slug of one synced pattern...
      'patterns/hero.php':
        '<?php\n/**\n * Title: Hero\n * Slug: example-domain/hero\n */\n?>\n<p/>',
      // ...and another file registering the namespaced slug of a second one.
      'patterns/promo-banner.php':
        '<?php\n/**\n * Title: Promo\n * Slug: example-domain/promo\n */\n?>\n<p/>',
    })
    const p = await plan(dir, {
      ...site(),
      syncedPatterns: [
        cta({ id: 1, slug: 'hero', title: 'Hero' }),
        cta({ id: 2, slug: 'promo', title: 'Promo' }),
        cta({ id: 3, slug: 'odd/slug', title: 'Odd' }),
        cta({ id: 4, slug: 'raw-php', title: 'Raw', content: '<?php echo 1; ?>' }),
      ],
    })
    expect(p.items.filter((i) => i.kind === 'pattern')).toEqual([])
    expect(p.patterns).toEqual([])
    expect(p.notBaked).toEqual([
      {
        kind: 'synced-pattern',
        title: 'Hero',
        reason: 'patterns/hero.php exists and was not baked from this synced pattern (wp_block 1)',
      },
      {
        kind: 'synced-pattern',
        title: 'Promo',
        reason: 'patterns/promo-banner.php already registers the pattern example-domain/promo',
      },
      { kind: 'synced-pattern', title: 'Odd', reason: 'its slug "odd/slug" is not a plain slug' },
      {
        kind: 'synced-pattern',
        title: 'Raw',
        reason: 'its content holds "<?", which PHP would run in a pattern file',
      },
    ])
  })
})

/** Plans and prepares a bake of `decisions`, writes the files, and returns the output. */
async function bake(
  dir: string,
  snap: SiteSnapshot,
  decisions: Array<[string, Resolution]>,
  manifest: BakeManifest | null = null
) {
  const plan = await buildPlan({
    environment: 'local',
    themeDir: dir,
    snapshot: snap,
    manifest,
    committedAt,
  })
  const files = new Map<string, string | null>()
  for (const i of plan.items) {
    if (i.kind === 'styles') continue
    const file = path.join(dir, i.file)
    files.set(i.file, fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null)
  }
  const out = prepareBake({
    plan,
    snapshot: snap,
    themeJson: fs.readFileSync(path.join(dir, 'theme.json'), 'utf8'),
    files,
    manifest,
    decisions: new Map(decisions),
    fonts: {
      plan: { families: [], copies: [], unused: [], flags: [], themeSources: [], used: [] },
      bytes: new Map(),
    },
    existingFonts: new Map(),
    now: NOW,
  })
  for (const w of out.writes) fs.outputFileSync(path.join(dir, w.relPath), w.content)
  return out
}

const LANDING_WITH_PATTERN =
  '<!-- wp:heading --><h2>Landing</h2><!-- /wp:heading -->\n<!-- wp:pattern {"slug":"example-domain/call-to-action"} /-->'

describe('prepareBake with synced patterns', () => {
  it('bakes the pattern file and rewrites the ref in a template baked with it', async () => {
    const dir = themeDir()
    const out = await bake(dir, site(), [
      ['pattern:call-to-action', 'bake'],
      ['template:landing', 'bake'],
    ])
    const text = fs.readFileSync(path.join(dir, 'patterns/call-to-action.php'), 'utf8')
    expect(readPatternFile(text)).toEqual({
      // Own-site links are made root-relative, as in templates.
      body: `${CTA_BODY.replace('https://example.com/contact/', '/contact/')}\n`,
      slug: 'example-domain/call-to-action',
      bakedFrom: 41,
    })
    expect(fs.readFileSync(path.join(dir, 'templates/landing.html'), 'utf8')).toBe(
      LANDING_WITH_PATTERN
    )
    const env = out.manifest.environments.local
    expect(env.items['pattern:call-to-action']).toEqual({
      dbHash: hashOf(CTA_BODY),
      // The whole file, header included, so a hand-edited header is noticed.
      fileHash: hashOf(text),
      hashVersion: 2,
      bakedAt: NOW,
      resolution: 'bake',
    })
    expect(env.pendingClear.map((c) => c.key).sort()).toEqual([
      'pattern:call-to-action',
      'template:landing',
    ])
    // A pattern is never registered in theme.json; the template still is.
    expect(out.summary.find((s) => s.key === 'pattern:call-to-action')?.registered).toBeUndefined()
    // The template's ref is gone, so it carries no synced-pattern flag.
    expect(env.openFlags.filter((f) => f.key === 'template:landing')).toEqual([])
  })

  it('rewrites the ref to a pattern already baked and in step', async () => {
    const dir = themeDir({
      'patterns/call-to-action.php': patternFileText({
        id: 41,
        title: 'Call to action',
        slug: 'example-domain/call-to-action',
        body: CTA_BODY,
      }),
    })
    await bake(dir, site(), [['template:landing', 'bake']])
    expect(fs.readFileSync(path.join(dir, 'templates/landing.html'), 'utf8')).toBe(
      LANDING_WITH_PATTERN
    )
  })

  it('keeps the ref, flagged, when the pattern is skipped', async () => {
    const dir = themeDir()
    const out = await bake(dir, site(), [
      ['pattern:call-to-action', 'skip'],
      ['template:landing', 'bake'],
    ])
    expect(fs.existsSync(path.join(dir, 'patterns/call-to-action.php'))).toBe(false)
    expect(fs.readFileSync(path.join(dir, 'templates/landing.html'), 'utf8')).toContain(
      '<!-- wp:block {"ref":41} /-->'
    )
    expect(out.manifest.environments.local.openFlags).toContainEqual({
      key: 'template:landing',
      kind: 'synced-pattern',
      line: 2,
      detail: 'pattern 41',
    })
  })

  it('hashes the whole kept pattern file for a clear', async () => {
    const text = patternFileText({
      id: 41,
      title: 'Call to action',
      slug: 'example-domain/call-to-action',
      body: '<!-- wp:paragraph --><p>The file wins.</p><!-- /wp:paragraph -->',
    })
    const dir = themeDir({ 'patterns/call-to-action.php': text })
    const out = await bake(dir, site(), [['pattern:call-to-action', 'clear']])
    expect(out.manifest.environments.local.items['pattern:call-to-action']).toMatchObject({
      fileHash: hashOf(text),
      hashVersion: 2,
    })
    expect(out.manifest.environments.local.pendingClear.map((c) => c.key)).toEqual([
      'pattern:call-to-action',
    ])
  })
})

describe('checkPendingClears with synced patterns', () => {
  async function bakeAndCheck(
    pattern: SyncedPattern,
    decisions: Array<[string, Resolution]>,
    edit?: (dir: string) => void
  ) {
    const dir = themeDir()
    const snap = site(pattern)
    const out = await bake(dir, snap, decisions)
    edit?.(dir)
    const after = await buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot: snap,
      manifest: out.manifest,
      committedAt,
    })
    return checkPendingClears({
      environment: 'local',
      themeDir: dir,
      snapshot: snap,
      manifest: out.manifest,
      plan: after,
    })
  }
  const both: Array<[string, Resolution]> = [
    ['pattern:call-to-action', 'bake'],
    ['template:landing', 'bake'],
  ]

  it('readies the pattern when its only use is a template that clears with it', async () => {
    const result = await bakeAndCheck(cta({ usedBy: [use({})] }), both)
    expect(result.skipped).toEqual([])
    expect(result.ready.map((c) => [c.key, c.type, c.slug]).sort()).toEqual([
      ['pattern:call-to-action', 'wp_block', 'call-to-action'],
      ['template:landing', 'wp_template', 'landing'],
    ])
    expect(result.ready.find((c) => c.type === 'wp_block')).toMatchObject({
      modifiedGmt: '2026-12-01T09:00:00Z',
      contentHash: sha256(CTA_BODY),
      title: 'Call to action',
    })
  })

  it('holds the pattern back while a post or another template still uses it', async () => {
    const result = await bakeAndCheck(
      cta({
        usedBy: [
          use({}),
          use({ id: 12, type: 'page', slug: 'about', ownTheme: false }),
          use({ id: 13, type: 'wp_template_part', slug: 'footer', ownTheme: true }),
        ],
      }),
      both
    )
    expect(result.ready.map((c) => c.key)).toEqual(['template:landing'])
    expect(result.skipped).toEqual([
      {
        key: 'pattern:call-to-action',
        reason:
          'still used by page 12, part:footer (its database copy); trashing the synced pattern would break those uses ' +
          '(replace them with the theme pattern, or keep the synced pattern with stratawp bake and skip)',
      },
    ])
  })

  it('holds the pattern back when the template using it does not clear', async () => {
    const result = await bakeAndCheck(cta({ usedBy: [use({})] }), [
      ['pattern:call-to-action', 'bake'],
      ['template:landing', 'skip'],
    ])
    expect(result.ready).toEqual([])
    expect(result.skipped.map((s) => s.reason)).toEqual([
      'still used by template:landing (its database copy); trashing the synced pattern would break that use ' +
        '(replace them with the theme pattern, or keep the synced pattern with stratawp bake and skip)',
    ])
  })

  it('skips a pattern whose markup or header changed since the bake', async () => {
    const file = 'patterns/call-to-action.php'
    const changed = [
      {
        key: 'pattern:call-to-action',
        reason: 'the theme file changed since the bake; run stratawp bake again before clearing',
      },
    ]
    const header = await bakeAndCheck(cta(), [['pattern:call-to-action', 'bake']], (dir) => {
      const p = path.join(dir, file)
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('Title: Call to action', 'Title: CTA'))
    })
    expect(header.ready).toEqual([])
    expect(header.skipped).toEqual(changed)

    const body = await bakeAndCheck(cta(), [['pattern:call-to-action', 'bake']], (dir) => {
      fs.appendFileSync(
        path.join(dir, file),
        '<!-- wp:paragraph --><p>New</p><!-- /wp:paragraph -->'
      )
    })
    expect(body.ready).toEqual([])
    expect(body.skipped).toEqual(changed)
  })

  describe('a manifest entry recorded before the header joined the hash', () => {
    /** Bakes, then turns the pattern's entry back into the old markup-only form. */
    async function legacy() {
      const dir = themeDir()
      const snap = site(cta())
      const out = await bake(dir, snap, [['pattern:call-to-action', 'bake']])
      const file = path.join(dir, 'patterns/call-to-action.php')
      const { hashVersion: _dropped, ...entry } =
        out.manifest.environments.local.items['pattern:call-to-action']
      const manifest = recordItem(out.manifest, 'local', 'pattern:call-to-action', {
        ...entry,
        fileHash: hashOf(readPatternFile(fs.readFileSync(file, 'utf8')).body),
      })
      const check = async (m: BakeManifest) =>
        checkPendingClears({
          environment: 'local',
          themeDir: dir,
          snapshot: snap,
          manifest: m,
          plan: await buildPlan({
            environment: 'local',
            themeDir: dir,
            snapshot: snap,
            manifest: m,
            committedAt,
          }),
        })
      return { dir, snap, file, manifest, check }
    }

    it('still matches the unchanged file, and plans it in step', async () => {
      const { dir, snap, manifest, check } = await legacy()
      expect((await check(manifest)).ready.map((c) => c.key)).toEqual(['pattern:call-to-action'])
      const plan = await buildPlan({
        environment: 'local',
        themeDir: dir,
        snapshot: snap,
        manifest,
        committedAt,
      })
      expect(plan.patterns.map((p) => p.status)).toEqual(['in-step'])
    })

    it('still notices a markup change, but not a header change', async () => {
      const { file, manifest, check } = await legacy()
      const original = fs.readFileSync(file, 'utf8')
      fs.writeFileSync(file, original.replace('Title: Call to action', 'Title: CTA'))
      expect((await check(manifest)).ready.map((c) => c.key)).toEqual(['pattern:call-to-action'])
      fs.writeFileSync(file, `${original}<!-- wp:paragraph --><p>New</p><!-- /wp:paragraph -->`)
      expect((await check(manifest)).ready).toEqual([])
    })

    it('is rewritten to the whole-file hash by the next bake that writes the manifest', async () => {
      const { dir, snap, file, manifest } = await legacy()
      const out = await bake(dir, snap, [['template:landing', 'bake']], manifest)
      expect(out.manifest.environments.local.items['pattern:call-to-action']).toMatchObject({
        fileHash: hashOf(fs.readFileSync(file, 'utf8')),
        hashVersion: 2,
      })
    })

    it('is kept as it is when the markup changed since it was recorded', async () => {
      const { dir, snap, file, manifest } = await legacy()
      fs.appendFileSync(file, '<!-- wp:paragraph --><p>New</p><!-- /wp:paragraph -->')
      const out = await bake(dir, snap, [['template:landing', 'bake']], manifest)
      expect(out.manifest.environments.local.items['pattern:call-to-action']).toEqual(
        manifest.environments.local.items['pattern:call-to-action']
      )
    })
  })

  it('treats a pattern gone from the site as gone', async () => {
    const dir = themeDir()
    const out = await bake(dir, site(cta()), [['pattern:call-to-action', 'bake']])
    const snap = { ...site(cta()), syncedPatterns: [] }
    const result = await checkPendingClears({
      environment: 'local',
      themeDir: dir,
      snapshot: snap,
      manifest: out.manifest,
      plan: await buildPlan({
        environment: 'local',
        themeDir: dir,
        snapshot: snap,
        manifest: out.manifest,
        committedAt,
      }),
    })
    expect(result.gone).toEqual(['pattern:call-to-action'])
  })
})

describe('pattern file header from a hostile title', () => {
  it.each([
    'Promo **//echo shell_exec("id");/* x',
    '*/*/*/ phpinfo(); /*',
    'Sale ??>> <?php echo 1; ?>',
    '<<??php system("id"); ??>>',
    '****////',
  ])('cannot close the comment or open PHP: %s', (title) => {
    const text = patternFileText({
      id: 7,
      title,
      slug: 'acme/promo',
      body: '<!-- wp:paragraph /-->',
    })
    const header = text.slice(0, text.indexOf('?>'))
    // The only comment closer is the header's own, and the only PHP tags are the file's own.
    expect(header.match(/\*\//g)).toHaveLength(1)
    expect(text.match(/<\?/g)).toHaveLength(1)
    expect(text.match(/\?>/g)).toHaveLength(1)
    expect(header).toMatch(/^<\?php\n\/\*\*\n \* Title: [^\n]*\n/)
  })
})
