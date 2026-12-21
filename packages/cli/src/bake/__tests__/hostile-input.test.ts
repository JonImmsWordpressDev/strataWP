/**
 * Hostile values from the site, fed through every place bake writes site data into theme files:
 * template, part and pattern files (and their paths), the pattern header, inlined menus, block
 * attributes, theme.json (registration and Global Styles), font file names and design token
 * files. Each written file must not run PHP and must stay inside its folder.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'child_process'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { buildPlan } from '../plan'
import { prepareBake } from '../prepare'
import type { BakeInput, Resolution } from '../prepare'
import { patternFileText, readPatternFile } from '../patterns'
import { mergeGlobalStyles } from '../merge-styles'
import { planFonts } from '../fonts'
import { serializeBlockAttributes } from '../serialize'
import { makePortable } from '../transforms'
import { themeFilePath } from '../write'
import type { FileWrite } from '../write'
import type { SiteSnapshot, SyncedPattern } from '../reader'
import { bakeSnapshot } from './fixtures/bake'
import { item } from './fixtures/snapshot'
import { writeBackPresets } from '../../tokens/write-back'
import { bakeIntoTokens } from '../tokens'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))
const tmp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-hostile-'))
  dirs.push(dir)
  return dir
}

const PAYLOAD = '<?php echo "PWNED"; ?>'
const LONG = 'x'.repeat(20000)

/** Strings that try to close a comment, open PHP, break JSON or a line, in every split form. */
const HOSTILE_TEXT = [
  PAYLOAD,
  '*/ <?php echo "PWNED"; /*',
  '**//<?php echo "PWNED"; ?>',
  '*/*/*/ <?= "PWNED" ?>',
  '<<??php echo "PWNED"; ??>>',
  '?>?> <?php echo "PWNED";',
  'a\u0000b<?php echo "PWNED"; ?>',
  'line\n * Slug: evil/override\n */ ?><?php echo "PWNED"; ?>',
  'tab\tcr\rlf\n',
  '"}]}, "evil": true, {"',
  '\\"\\u0022--><!--',
  LONG,
]

/** Slugs that try to leave their folder or are not plain. */
const HOSTILE_SLUGS = [
  '../functions',
  '../../wp-config',
  '..',
  '.',
  '',
  'a/b',
  'a\\b',
  '/etc/passwd',
  'C:\\evil',
  'evil\u0000.php',
  'evil\n',
  'evil.php',
  ' evil',
  '-evil',
]

const PHP = (() => {
  try {
    execFileSync('php', ['-v'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

/** Runs a PHP file and returns what it printed. Only used where PHP is installed. */
function runPhp(text: string): string {
  const file = path.join(tmp(), 'run.php')
  fs.writeFileSync(file, text)
  return execFileSync('php', ['-n', file], { encoding: 'utf8' })
}

/**
 * The checks every pattern file must pass: exactly one PHP block (the header), exactly one
 * comment closer (the header's), and the markup after it. With PHP installed, the file is run
 * too: it must print its markup and nothing else.
 */
function expectInertPattern(text: string) {
  expect(text.match(/<\?/g)).toHaveLength(1)
  expect(text.match(/\?>/g)).toHaveLength(1)
  const header = text.slice(0, text.indexOf('?>'))
  expect(header.match(/\*\//g)).toHaveLength(1)
  expect(header).toMatch(/^<\?php\n\/\*\*\n \* Title: [^\n]*\n \* Slug: [^\n]*\n \* Baked from: /)
  // eslint-disable-next-line no-control-regex
  expect(header).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f]/)
  if (PHP) expect(runPhp(text)).toBe(readPatternFile(text).body)
}

/** Every write lands inside the theme, in a folder bake writes to, with a plain file name. */
function expectInsideTheme(writes: FileWrite[]) {
  for (const w of writes) {
    expect(w.relPath).toMatch(
      /^(templates\/[A-Za-z0-9][A-Za-z0-9_-]*\.html|parts\/[A-Za-z0-9][A-Za-z0-9_-]*\.html|patterns\/[A-Za-z0-9][A-Za-z0-9_-]*\.php|assets\/fonts\/[A-Za-z0-9._-]+|tokens\/[A-Za-z0-9._/-]+\.json|theme\.json|\.stratawp-bake\.json)$/
    )
    expect(path.posix.normalize(w.relPath)).toBe(w.relPath)
    expect(w.relPath.split('/')).not.toContain('..')
  }
}

const NO_FONTS: BakeInput['fonts'] = {
  plan: { families: [], copies: [], unused: [], flags: [], themeSources: [], used: [] },
  bytes: new Map(),
}
const T = '2026-12-01T00:00:00Z'

/** Plans and prepares a bake of every item in the snapshot against an empty theme. */
async function bakeAll(snapshot: SiteSnapshot, files: Record<string, string> = {}) {
  const dir = tmp()
  fs.outputFileSync(path.join(dir, 'theme.json'), '{\n  "version": 3\n}\n')
  for (const [rel, text] of Object.entries(files)) fs.outputFileSync(path.join(dir, rel), text)
  const plan = await buildPlan({
    environment: 'local',
    themeDir: dir,
    snapshot,
    manifest: null,
    committedAt: async () => null,
  })
  const state = new Map<string, string | null>()
  const decisions = new Map<string, Resolution>()
  for (const i of plan.items) {
    if (i.kind === 'styles') continue
    decisions.set(i.key, 'bake')
    try {
      const rel = themeFilePath(i.kind, i.slug ?? '')
      state.set(rel, files[rel] ?? null)
    } catch {
      // refused by prepareBake
    }
  }
  const out = prepareBake({
    plan,
    snapshot,
    themeJson: fs.readFileSync(path.join(dir, 'theme.json'), 'utf8'),
    files: state,
    manifest: null,
    decisions,
    now: T,
    fonts: NO_FONTS,
    existingFonts: new Map(),
  })
  return { plan, out }
}

const synced = (over: Partial<SyncedPattern>): SyncedPattern => ({
  id: 3,
  slug: 'promo',
  title: 'Promo',
  content: '<!-- wp:paragraph --><p>Promo</p><!-- /wp:paragraph -->',
  modifiedGmt: T,
  usedBy: [],
  ...over,
})

const site = (over: Partial<SiteSnapshot>): SiteSnapshot => ({
  ...bakeSnapshot,
  templates: [],
  navigation: [],
  syncedPatterns: [],
  ...over,
})

describe('hostile site input: file paths', () => {
  it.each(HOSTILE_SLUGS)('refuses the slug %j for every kind', (slug) => {
    for (const kind of ['template', 'part', 'pattern'] as const) {
      expect(() => themeFilePath(kind, slug)).toThrow(/Refusing the/)
    }
  })

  it('never writes outside templates/, parts/ or patterns/ for hostile slugs', async () => {
    const { plan, out } = await bakeAll(
      site({
        templates: HOSTILE_SLUGS.flatMap((slug) => [
          item('wp_template', slug, PAYLOAD, T),
          item('wp_template_part', slug, PAYLOAD, T),
        ]),
        syncedPatterns: HOSTILE_SLUGS.map((slug, i) => synced({ id: 100 + i, slug })),
      })
    )
    expectInsideTheme(out.writes)
    expect(out.writes.filter((w) => w.relPath !== '.stratawp-bake.json')).toEqual([])
    // Patterns are refused at plan time, templates and parts when the bake is prepared.
    expect(plan.notBaked.filter((n) => n.kind === 'synced-pattern')).toHaveLength(
      HOSTILE_SLUGS.length
    )
    expect(out.refused.length).toBeGreaterThan(0)
  })
})

describe('hostile site input: pattern files', () => {
  it.each(HOSTILE_TEXT.map((t) => [JSON.stringify(t).slice(0, 60), t]))(
    'a hostile title cannot run PHP: %s',
    (_label, title) => {
      expectInertPattern(
        patternFileText({ id: 7, title, slug: 'acme/promo', body: '<!-- wp:paragraph /-->' })
      )
    }
  )

  it('a hostile title cannot add or override a header line', () => {
    const text = patternFileText({
      id: 7,
      title: 'x\n * Slug: evil/override\r * Inserter: no\u0000 * Categories: evil',
      slug: 'acme/promo',
      body: '<!-- wp:paragraph /-->',
    })
    expect(readPatternFile(text)).toMatchObject({ slug: 'acme/promo', bakedFrom: 7 })
    expect(text.split('\n').filter((l) => /^\s*\*\s*(Slug|Inserter|Categories):/.test(l))).toEqual([
      ' * Slug: acme/promo',
    ])
  })

  it('every hostile title baked end to end gives an inert pattern file', async () => {
    const { out } = await bakeAll(
      site({
        syncedPatterns: HOSTILE_TEXT.map((title, i) =>
          synced({ id: 10 + i, slug: `p${i}`, title })
        ),
      })
    )
    expectInsideTheme(out.writes)
    const files = out.writes.filter((w) => w.relPath.startsWith('patterns/'))
    expect(files).toHaveLength(HOSTILE_TEXT.length)
    for (const w of files) expectInertPattern(String(w.content))
  })

  it.each([PAYLOAD, '<?= 1 ?>', '<? echo 1;', 'a <?xml version="1.0"?>'])(
    'refuses pattern markup holding %j',
    async (php) => {
      const { plan, out } = await bakeAll(
        site({ syncedPatterns: [synced({ content: `<!-- wp:html -->${php}<!-- /wp:html -->` })] })
      )
      expect(plan.notBaked).toContainEqual({
        kind: 'synced-pattern',
        title: 'Promo',
        reason: 'its content holds "<?", which PHP would run in a pattern file',
      })
      expect(out.writes.filter((w) => w.relPath.startsWith('patterns/'))).toEqual([])
    }
  )

  it('refuses a pattern when a menu it inlines holds PHP', async () => {
    const { out } = await bakeAll(
      site({
        navigation: [
          {
            id: 6,
            title: 'Menu',
            content: `<!-- wp:navigation-link {"label":"Home","url":"/"} /-->${PAYLOAD}`,
            modifiedGmt: T,
          },
        ],
        syncedPatterns: [synced({ content: '<!-- wp:navigation {"ref":6} /-->' })],
      })
    )
    expect(out.writes.filter((w) => w.relPath.startsWith('patterns/'))).toEqual([])
    expect(out.refused).toEqual([
      {
        key: 'pattern:promo',
        reason: 'an inlined menu holds "<?", which PHP would run in a pattern file',
      },
    ])
  })

  it('still bakes a pattern whose inlined menu is plain markup', async () => {
    const { out } = await bakeAll(
      site({
        navigation: [
          {
            id: 6,
            title: 'Menu',
            content: '<!-- wp:navigation-link {"label":"Home","url":"/"} /-->',
            modifiedGmt: T,
          },
        ],
        syncedPatterns: [synced({ content: '<!-- wp:navigation {"ref":6} /-->' })],
      })
    )
    const file = out.writes.find((w) => w.relPath === 'patterns/promo.php')
    expect(file).toBeDefined()
    expectInertPattern(String(file?.content))
  })
})

describe('hostile site input: templates, parts and block attributes', () => {
  it('writes template and part markup only as .html, which WordPress reads and never runs', async () => {
    const { out } = await bakeAll(
      site({
        templates: [
          { ...item('wp_template', 'landing', PAYLOAD, T), title: HOSTILE_TEXT[2] },
          { ...item('wp_template_part', 'promo', PAYLOAD, T), title: HOSTILE_TEXT[9] },
        ],
      })
    )
    expectInsideTheme(out.writes)
    expect(out.writes.map((w) => w.relPath)).toEqual([
      'templates/landing.html',
      'parts/promo.html',
      'theme.json',
      '.stratawp-bake.json',
    ])
  })

  it.each(HOSTILE_TEXT.map((t) => [JSON.stringify(t).slice(0, 60), t]))(
    'a hostile title registers in theme.json as data: %s',
    async (_label, title) => {
      const { out } = await bakeAll(
        site({
          templates: [
            { ...item('wp_template', 'landing', 'x', T), title },
            { ...item('wp_template_part', 'promo', 'x', T), title },
          ],
        })
      )
      const themeJson = JSON.parse(
        String(out.writes.find((w) => w.relPath === 'theme.json')?.content)
      )
      expect(themeJson.customTemplates).toEqual([{ name: 'landing', title }])
      expect(themeJson.templateParts).toEqual([{ name: 'promo', title, area: 'uncategorized' }])
      expect(Object.keys(themeJson).sort()).toEqual(['customTemplates', 'templateParts', 'version'])
    }
  )

  it.each(HOSTILE_TEXT.map((t) => [JSON.stringify(t).slice(0, 60), t]))(
    'block attributes cannot close the block comment: %s',
    (_label, value) => {
      const json = serializeBlockAttributes({ label: value, url: value })
      expect(json).not.toMatch(/--|<|>/)
      expect(JSON.parse(json)).toEqual({ label: value, url: value })
    }
  )

  it('a hostile menu label stays inside its block comment when inlined', () => {
    const label = '--> <?php echo "PWNED"; ?> <!--'
    const result = makePortable('<!-- wp:navigation {"ref":6} /-->', {
      homeUrl: 'https://example.com',
      navigation: new Map([
        [6, { content: `<!-- wp:navigation-link ${serializeBlockAttributes({ label })} /-->` }],
      ]),
    })
    expect(result.inlinedMenus).toEqual([6])
    expect(result.content).not.toContain('<?')
    const comments = result.content.match(/<!--[\s\S]*?-->/g) ?? []
    expect(comments.join('')).toBe(result.content.replace(/\n/g, ''))
  })
})

describe('hostile site input: Global Styles into theme.json', () => {
  const THEME_JSON = '{\n  "version": 3,\n  "settings": {},\n  "styles": {}\n}\n'

  it.each(HOSTILE_TEXT.map((t) => [JSON.stringify(t).slice(0, 60), t]))(
    'values and keys stay JSON data: %s',
    (_label, value) => {
      const user = {
        settings: {
          color: { palette: { custom: [{ slug: 'brand', color: value, name: value }] } },
          custom: { [value]: value },
        },
        styles: { css: value, color: { text: value }, blocks: { [value]: { css: value } } },
      }
      const { themeJson } = mergeGlobalStyles(THEME_JSON, user)
      const root = JSON.parse(themeJson)
      expect(root.version).toBe(3)
      expect(root.settings.color.palette).toEqual([{ slug: 'brand', color: value, name: value }])
      expect(root.settings.custom[value]).toBe(value)
      expect(root.styles.css).toBe(value)
      expect(root.styles.blocks[value]).toEqual({ css: value })
      expect(Object.keys(root).sort()).toEqual(['settings', 'styles', 'version'])
    }
  )

  it('a __proto__ key in the record neither pollutes objects nor reaches theme.json', () => {
    const record = JSON.parse(
      '{"settings":{"__proto__":{"polluted":true},"custom":{"__proto__":{"polluted":true}}},' +
        '"styles":{"__proto__":{"polluted":true},"color":{"text":"#000"}}}'
    )
    const { themeJson } = mergeGlobalStyles(THEME_JSON, record)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    const root = JSON.parse(themeJson)
    expect(root.styles.color).toEqual({ text: '#000' })
    expect(JSON.stringify(root)).not.toContain('polluted')
  })
})

describe('hostile site input: font file names', () => {
  const SLUG_LIKE = [...HOSTILE_SLUGS, '..', 'a..b', 'inter']

  it('every copy lands directly in assets/fonts with a plain file name', () => {
    const plan = planFonts({
      snapshotFonts: SLUG_LIKE.map((s, i) => ({
        slug: `lib${i}`,
        name: 'Lib',
        fontFamily: 'Lib',
        faces: [
          {
            fontWeight: s,
            fontStyle: s,
            src: `https://example.com/wp-content/uploads/fonts/${encodeURIComponent(s)}.woff2`,
            file: s,
          },
        ],
      })),
      user: {
        settings: {
          typography: {
            // Theme-origin families are planned even when nothing uses them.
            fontFamilies: {
              theme: [
                ...SLUG_LIKE.map((s, i) => ({
                  slug: `lib${i}`,
                  name: 'Lib',
                  fontFamily: 'Lib',
                  fontFace: [{ fontFamily: 'Lib', fontWeight: s, fontStyle: s, src: [''] }],
                })),
                ...SLUG_LIKE.map((s) => ({
                  slug: s,
                  name: s,
                  fontFamily: s,
                  fontFace: [
                    {
                      fontFamily: s,
                      fontWeight: s,
                      fontStyle: s,
                      src: [`https://fonts.example/${encodeURIComponent(s)}/x.woff2`],
                    },
                  ],
                })),
              ],
            },
          },
        },
      },
      usedText: [],
      themeJson: { version: 3 },
    })
    // The plain ones are copied; the rest are flagged, never written under another name.
    expect(plan.copies.length).toBeGreaterThan(0)
    expect(plan.flags.length).toBeGreaterThan(0)
    expectInsideTheme(plan.copies.map((c) => ({ relPath: c.relPath, content: '' })))
    for (const c of plan.copies) {
      expect(c.relPath).toMatch(/^assets\/fonts\/[A-Za-z0-9._-]+$/)
      expect(['.', '..']).not.toContain(c.relPath.slice('assets/fonts/'.length))
    }
    for (const family of plan.families) {
      for (const face of (family as { fontFace?: Array<{ src: unknown }> }).fontFace ?? []) {
        for (const src of ([] as unknown[]).concat(face.src)) {
          expect(String(src)).toMatch(/^file:\.\/assets\/fonts\/[A-Za-z0-9._-]+$/)
        }
      }
    }
  })
})

describe('hostile site input: design token files', () => {
  const COLOR = {
    path: 'tokens/color.json',
    text: '{\n\t"color": {\n\t\t"$type": "color",\n\t\t"base": { "$value": "#ffffff", "$description": "Base" }\n\t}\n}\n',
  }
  const theme = (entries: Array<Record<string, string>>) => ({
    version: 3,
    settings: { color: { palette: entries } },
  })
  const BASE = { slug: 'base', color: '#ffffff', name: 'Base' }

  it.each([
    '$type',
    '$value',
    '__proto__',
    'constructor',
    'a.b',
    '{color.base}',
    'a"b',
    'x\u0000y',
    '../evil',
    '',
  ])('a preset slug that is not a token name is reported, not written: %j', (slug) => {
    const out = writeBackPresets(
      [COLOR],
      theme([BASE]),
      theme([BASE, { slug, color: '#123456', name: 'New' }])
    )
    expect(out.files).toEqual([])
    expect(out.conflicts).toEqual([
      expect.objectContaining({ path: `color.${slug}`, file: 'tokens/color.json' }),
    ])
  })

  it.each(HOSTILE_TEXT.map((t) => [JSON.stringify(t).slice(0, 60), t]))(
    'a hostile name or value stays JSON data in the token file it belongs to: %s',
    (_label, value) => {
      const out = writeBackPresets(
        [COLOR],
        theme([BASE]),
        theme([
          { ...BASE, name: value },
          { slug: 'brand', color: value, name: value },
        ])
      )
      expect(out.files.map((f) => f.path)).toEqual(['tokens/color.json'])
      const color = JSON.parse(out.files[0].text).color
      expect(color.$type).toBe('color')
      expect(color.base.$description).toBe(value)
      expect(color.brand).toEqual({ $value: value, $description: value })
    }
  )

  it('bakeIntoTokens writes only the token files it was given', () => {
    const before = JSON.stringify(theme([BASE]))
    const after = JSON.stringify(
      theme([BASE, { slug: '../../evil', color: '#000000', name: PAYLOAD }])
    )
    const { report } = bakeIntoTokens(before, after, [COLOR])
    expectInsideTheme(report.writes)
    for (const w of report.writes) expect(w.relPath).toBe(COLOR.path)
  })
})
