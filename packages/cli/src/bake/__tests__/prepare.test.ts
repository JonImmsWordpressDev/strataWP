import { afterEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { buildPlan } from '../plan'
import { prepareBake } from '../prepare'
import type { BakeInput, Resolution } from '../prepare'
import { BakeError } from '../errors'
import { MANIFEST_FILE, recordItem, recordMenu, queueClear, setOpenFlags } from '../manifest'
import type { BakeManifest } from '../manifest'
import type { SiteSnapshot } from '../reader'
import { item } from './fixtures/snapshot'
import {
  BAKE_DATES,
  BAKE_FILES,
  BAKE_THEME_JSON,
  LORA,
  STYLES_RECORD,
  STYLES_THEME_JSON,
  bakeSnapshot,
  fontBytes,
  stylesSnapshot,
} from './fixtures/bake'
import { fontNeeds, themeBlockFiles } from '../font-needs'
import { stylesDbHash, stylesFileHash, userStyles } from '../styles'
import type { FileWrite } from '../write'
import type { TokenFile } from '../../tokens'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))

const NOW = '2026-12-13T10:00:00Z'
const committedAt = async () => '2026-12-13T00:00:00+00:00'
const NO_FONTS: BakeInput['fonts'] = {
  plan: { families: [], copies: [], unused: [], flags: [], themeSources: [], used: [] },
  bytes: new Map(),
}

async function planFor(
  snapshot: SiteSnapshot,
  files: Record<string, string>,
  manifest: BakeManifest | null = null,
  dates: (rel: string) => Promise<string | null> = async (rel) => BAKE_DATES[rel] ?? null
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-prep-'))
  dirs.push(dir)
  for (const [rel, content] of Object.entries(files))
    fs.outputFileSync(path.join(dir, rel), content)
  const plan = await buildPlan({
    environment: 'local',
    themeDir: dir,
    snapshot,
    manifest,
    committedAt: dates,
  })
  return plan
}

/** The text content of one write; fails the test when it is missing or binary. */
function textOf(writes: FileWrite[], rel: string): string {
  const write = writes.find((w) => w.relPath === rel)
  if (!write) throw new Error(`no write for ${rel}`)
  if (typeof write.content !== 'string') throw new Error(`${rel} was written as binary`)
  return write.content
}

/** The bytes of one write; fails the test when it is missing or text. */
function bytesOf(writes: FileWrite[], rel: string): Buffer {
  const write = writes.find((w) => w.relPath === rel)
  if (!write) throw new Error(`no write for ${rel}`)
  if (typeof write.content === 'string') throw new Error(`${rel} was written as text`)
  return write.content
}

const decide = (entries: Array<[string, Resolution]>) => new Map(entries)
const toFiles = (r: Record<string, string>) => new Map<string, string | null>(Object.entries(r))

async function input(overrides: Partial<BakeInput> = {}): Promise<BakeInput> {
  const plan = await planFor(bakeSnapshot, BAKE_FILES)
  return {
    plan,
    snapshot: bakeSnapshot,
    themeJson: BAKE_THEME_JSON,
    files: toFiles(BAKE_FILES).set('parts/sidebar.html', null).set('templates/landing.html', null),
    manifest: null,
    fonts: NO_FONTS,
    existingFonts: new Map(),
    decisions: decide([
      ['template:page', 'bake'],
      ['part:sidebar', 'bake'],
      ['part:header', 'bake'],
      ['template:landing', 'bake'],
      ['template:archive', 'clear'],
      ['template:single', 'clear'],
    ]),
    now: NOW,
    ...overrides,
  }
}

describe('prepareBake', () => {
  it('writes theme files, theme.json and the manifest last', async () => {
    const out = prepareBake(await input())
    expect(out.writes.map((w) => w.relPath)).toEqual([
      'templates/page.html',
      'parts/sidebar.html',
      'parts/header.html',
      'templates/landing.html',
      'theme.json',
      MANIFEST_FILE,
    ])
    const write = (rel: string) => textOf(out.writes, rel)
    expect(write('templates/page.html')).not.toContain('"theme":')
    expect(write('parts/header.html')).not.toContain('"ref"')
    expect(write('parts/header.html')).toContain('Home')

    const themeJson = JSON.parse(write('theme.json'))
    expect(themeJson.templateParts).toEqual([
      { area: 'uncategorized', name: 'sidebar', title: 'Sidebar' },
    ])
    expect(themeJson.customTemplates).toEqual([{ name: 'landing', title: 'Landing' }])
    // an existing header part with a file is not registered again
    expect(out.summary.find((s) => s.key === 'part:header')?.registered).toBeUndefined()
    expect(out.summary.find((s) => s.key === 'part:sidebar')?.registered).toBe('templateParts')
    expect(out.summary.find((s) => s.key === 'template:landing')?.registered).toBe(
      'customTemplates'
    )
  })

  it('does not report a registration when theme.json already lists the entry as it is', async () => {
    const themeJson = `{
  "version": 3,
  "templateParts": [{ "area": "uncategorized", "name": "sidebar", "title": "Sidebar" }],
  "customTemplates": [{ "name": "landing", "title": "Landing" }]
}
`
    const out = prepareBake(await input({ themeJson }))
    expect(out.summary.find((s) => s.key === 'part:sidebar')?.registered).toBeUndefined()
    expect(out.summary.find((s) => s.key === 'template:landing')?.registered).toBeUndefined()
    expect(out.writes.map((w) => w.relPath)).not.toContain('theme.json')
    expect(out.writes.map((w) => w.relPath)).toContain('parts/sidebar.html')
  })

  it('keeps extra fields of an entry theme.json already lists', async () => {
    const themeJson = `{
  "version": 3,
  "templateParts": [],
  "customTemplates": [{ "name": "landing", "title": "Landing", "postTypes": ["page"] }]
}
`
    const out = prepareBake(await input({ themeJson }))
    expect(out.summary.find((s) => s.key === 'template:landing')?.registered).toBeUndefined()
    expect(JSON.parse(textOf(out.writes, 'theme.json')).customTemplates).toEqual([
      { name: 'landing', title: 'Landing', postTypes: ['page'] },
    ])
  })

  it('reports a registration when theme.json lists the entry with a different title', async () => {
    const themeJson = `{
  "version": 3,
  "templateParts": [{ "area": "uncategorized", "name": "sidebar", "title": "Old title" }]
}
`
    const out = prepareBake(await input({ themeJson }))
    expect(out.summary.find((s) => s.key === 'part:sidebar')?.registered).toBe('templateParts')
    expect(JSON.parse(textOf(out.writes, 'theme.json')).templateParts).toEqual([
      { area: 'uncategorized', name: 'sidebar', title: 'Sidebar' },
    ])
  })

  it('without a theme.json: writes the files, never a theme.json, and notes what to add', async () => {
    const out = prepareBake(await input({ themeJson: null }))
    expect(out.writes.map((w) => w.relPath)).not.toContain('theme.json')
    expect(out.writes.map((w) => w.relPath)).toContain('parts/sidebar.html')
    const part = out.summary.find((s) => s.key === 'part:sidebar')!
    expect(part.registered).toBeUndefined()
    expect(part.note).toContain('theme.json not found')
    expect(part.note).toContain('{"name":"sidebar","title":"Sidebar","area":"uncategorized"}')
    expect(out.summary.find((s) => s.key === 'template:landing')?.note).toContain(
      '{"name":"landing","title":"Landing"}'
    )
    expect(out.writes[out.writes.length - 1].relPath).toBe(MANIFEST_FILE)
  })

  it('records clears, pending clears, menus and flags in the manifest', async () => {
    const out = prepareBake(await input())
    const env = out.manifest.environments.local
    expect(env.items['template:archive']).toMatchObject({ resolution: 'clear' })
    expect(env.items['template:single'].fileHash).not.toBeNull()
    expect(env.items['template:page']).toMatchObject({ resolution: 'bake', bakedAt: NOW })
    expect(env.pendingClear.map((c) => c.key).sort()).toEqual([
      'part:header',
      'part:sidebar',
      'template:archive',
      'template:landing',
      'template:page',
      'template:single',
    ])
    expect(env.menus['6'].inlinedInto).toEqual(['parts/header.html'])
    expect(env.openFlags.some((f) => f.key === 'part:sidebar' && f.kind === 'uploads-url')).toBe(
      true
    )
    expect(
      out.writes.some((w) => w.relPath.includes('archive') || w.relPath.includes('single'))
    ).toBe(false)
    expect(JSON.parse(textOf(out.writes, MANIFEST_FILE))).toEqual(
      JSON.parse(JSON.stringify(out.manifest))
    )
  })

  it('writes a plugin template without registering it', async () => {
    const snapshot: SiteSnapshot = {
      ...bakeSnapshot,
      templates: [
        {
          ...item('wp_template', 'single-product', 'product db', '2026-11-20T12:00:00Z'),
          plugin: 'woocommerce',
        },
      ],
    }
    const plan = await planFor(snapshot, {})
    const out = prepareBake(
      await input({
        plan,
        snapshot,
        files: new Map([['templates/single-product.html', null]]),
        decisions: decide([['template:single-product', 'bake']]),
      })
    )
    expect(out.writes.map((w) => w.relPath)).toEqual([
      'templates/single-product.html',
      MANIFEST_FILE,
    ])
  })

  it('updates the title of a hierarchy-named template already in customTemplates, and skips unlisted ones', async () => {
    const snapshot: SiteSnapshot = {
      ...bakeSnapshot,
      templates: [
        { ...item('wp_template', 'page-wide', 'wide db', '2026-11-20T12:00:00Z'), title: 'Wide' },
      ],
    }
    const plan = await planFor(snapshot, {})
    const base = {
      plan,
      snapshot,
      files: new Map<string, string | null>([['templates/page-wide.html', null]]),
      decisions: decide([['template:page-wide', 'bake']]),
    }

    const listed = prepareBake(
      await input({
        ...base,
        themeJson:
          '{\n  "version": 3,\n  "customTemplates": [{ "name": "page-wide", "title": "Old" }]\n}\n',
      })
    )
    const json = JSON.parse(textOf(listed.writes, 'theme.json'))
    expect(json.customTemplates).toEqual([{ name: 'page-wide', title: 'Wide' }])

    const unlisted = prepareBake(await input(base))
    expect(unlisted.writes.map((w) => w.relPath)).toEqual([
      'templates/page-wide.html',
      MANIFEST_FILE,
    ])
  })

  it('falls back to the slug when the title is empty', async () => {
    const snapshot: SiteSnapshot = {
      ...bakeSnapshot,
      templates: [{ ...item('wp_template', 'landing', 'l', '2026-11-20T12:00:00Z'), title: '' }],
    }
    const plan = await planFor(snapshot, {})
    const out = prepareBake(
      await input({
        plan,
        snapshot,
        files: new Map([['templates/landing.html', null]]),
        decisions: decide([['template:landing', 'bake']]),
      })
    )
    const json = JSON.parse(textOf(out.writes, 'theme.json'))
    expect(json.customTemplates).toEqual([{ name: 'landing', title: 'landing' }])
  })

  it('records skip with the current file hash, and no pending clear', async () => {
    const out = prepareBake(await input({ decisions: decide([['template:page', 'skip']]) }))
    const env = out.manifest.environments.local
    expect(env.items['template:page']).toMatchObject({ resolution: 'skip' })
    expect(env.items['template:page'].fileHash).not.toBeNull()
    expect(env.pendingClear).toEqual([])
    expect(out.writes.map((w) => w.relPath)).toEqual([MANIFEST_FILE])
  })

  it('a skip cancels a clear queued by an earlier bake of that item', async () => {
    let prior = queueClear({ version: 1, environments: {} }, 'local', 'template:page', 'old')
    prior = queueClear(prior, 'local', 'part:header', 'old')
    const out = prepareBake(
      await input({ manifest: prior, decisions: decide([['template:page', 'skip']]) })
    )
    expect(out.manifest.environments.local.pendingClear).toEqual([
      { key: 'part:header', dbHash: 'old' },
    ])
  })

  it('stores each open flag with its detail', async () => {
    const out = prepareBake(await input({ decisions: decide([['part:sidebar', 'bake']]) }))
    expect(out.manifest.environments.local.openFlags).toEqual([
      {
        key: 'part:sidebar',
        kind: 'uploads-url',
        line: 2,
        detail: 'https://example.com/wp-content/uploads/2026/01/a.png',
      },
    ])
  })

  it('refuses an unsafe slug and writes nothing for it', async () => {
    const snapshot: SiteSnapshot = {
      ...bakeSnapshot,
      templates: [item('wp_template', '../evil', 'evil db', '2026-11-20T12:00:00Z')],
    }
    const plan = await planFor(snapshot, {})
    const out = prepareBake(
      await input({
        plan,
        snapshot,
        files: new Map(),
        decisions: decide([['template:../evil', 'bake']]),
      })
    )
    expect(out.refused).toHaveLength(1)
    expect(out.refused[0].key).toBe('template:../evil')
    expect(out.writes).toEqual([])
    expect(out.manifest.environments.local).toBeUndefined()
  })

  it('refreshes a file and its menu hash when the inlined menu was edited, then is in step', async () => {
    const first = prepareBake(await input())
    const files: Record<string, string> = { ...BAKE_FILES }
    for (const w of first.writes) {
      if (w.relPath.startsWith('templates/') || w.relPath.startsWith('parts/'))
        files[w.relPath] = textOf(first.writes, w.relPath)
    }
    const manifest = JSON.parse(textOf(first.writes, MANIFEST_FILE)) as BakeManifest
    const edited: SiteSnapshot = {
      ...bakeSnapshot,
      navigation: [
        {
          ...bakeSnapshot.navigation[0],
          content:
            '<!-- wp:navigation-link {"label":"Start","url":"https://example.com/start"} /-->',
        },
      ],
    }
    const plan = await planFor(edited, files, manifest, committedAt)
    const header = plan.items.find((i) => i.key === 'part:header')
    expect(header?.classification.status).toBe('bake')
    expect(header?.refreshMenus).toEqual([6])
    expect(plan.driftCount).toBe(1)

    const second = prepareBake({
      plan,
      snapshot: edited,
      themeJson: BAKE_THEME_JSON,
      files: toFiles(files),
      manifest,
      fonts: NO_FONTS,
      existingFonts: new Map(),
      decisions: decide([['part:header', 'bake']]),
      now: NOW,
    })
    const header2 = textOf(second.writes, 'parts/header.html')
    expect(header2).toContain('Start')
    expect(header2).not.toContain('Home')
    const manifest2 = JSON.parse(textOf(second.writes, MANIFEST_FILE)) as BakeManifest
    expect(manifest2.environments.local.menus['6'].hash).not.toBe(
      manifest.environments.local.menus['6'].hash
    )

    const after = await planFor(
      edited,
      { ...files, 'parts/header.html': header2 },
      manifest2,
      committedAt
    )
    expect(after.items.find((i) => i.key === 'part:header')?.classification.status).toBe('in-step')
    expect(after.driftCount).toBe(0)
  })

  it('keeping a changed file over an edited inlined menu accepts the menu, so it no longer holds the clear back', async () => {
    const first = prepareBake(await input())
    const files: Record<string, string> = { ...BAKE_FILES }
    for (const w of first.writes) {
      if (w.relPath.startsWith('templates/') || w.relPath.startsWith('parts/'))
        files[w.relPath] = textOf(first.writes, w.relPath)
    }
    files['parts/header.html'] += '\n<!-- wp:paragraph --><p>Tweak</p><!-- /wp:paragraph -->'
    const manifest = JSON.parse(textOf(first.writes, MANIFEST_FILE)) as BakeManifest
    const edited: SiteSnapshot = {
      ...bakeSnapshot,
      navigation: [
        {
          ...bakeSnapshot.navigation[0],
          content:
            '<!-- wp:navigation-link {"label":"Start","url":"https://example.com/start"} /-->',
        },
      ],
    }
    const plan = await planFor(edited, files, manifest, committedAt)
    expect(plan.items.find((i) => i.key === 'part:header')?.classification.status).toBe('conflict')
    expect(plan.openMenus.map((m) => m.id)).toEqual([6])

    const second = prepareBake({
      plan,
      snapshot: edited,
      themeJson: BAKE_THEME_JSON,
      files: toFiles(files),
      manifest,
      fonts: NO_FONTS,
      existingFonts: new Map(),
      decisions: decide([['part:header', 'clear']]),
      now: NOW,
    })
    expect(second.writes.map((w) => w.relPath)).toEqual([MANIFEST_FILE])
    const after = await planFor(edited, files, second.manifest, committedAt)
    expect(after.items.find((i) => i.key === 'part:header')?.classification.status).toBe('in-step')
    expect(after.openMenus).toEqual([])
    expect(second.manifest.environments.local.pendingClear.map((c) => c.key)).toContain(
      'part:header'
    )
  })

  it('ignores decisions for unknown items', async () => {
    const out = prepareBake(await input({ decisions: decide([['template:nope', 'bake']]) }))
    expect(out.refused).toEqual([])
    expect(out.writes).toEqual([])
  })

  it('writes nothing when there are no decisions', async () => {
    expect(prepareBake(await input({ decisions: new Map() })).writes).toEqual([])
  })

  it('run twice: every baked or cleared item is in step, and the second bake writes nothing', async () => {
    const first = prepareBake(await input())
    const files: Record<string, string> = { ...BAKE_FILES }
    for (const w of first.writes) {
      if (w.relPath.startsWith('templates/') || w.relPath.startsWith('parts/'))
        files[w.relPath] = textOf(first.writes, w.relPath)
    }
    const manifest = JSON.parse(textOf(first.writes, MANIFEST_FILE)) as BakeManifest
    const plan = await planFor(bakeSnapshot, files, manifest, committedAt)
    for (const key of [
      'template:page',
      'part:sidebar',
      'part:header',
      'template:landing',
      'template:archive',
      'template:single',
    ]) {
      expect(plan.items.find((i) => i.key === key)?.classification.status, key).toBe('in-step')
    }
    expect(plan.driftCount).toBe(0)
    expect(plan.openMenus).toEqual([])
    const second = prepareBake({
      plan,
      snapshot: bakeSnapshot,
      themeJson: BAKE_THEME_JSON,
      files: toFiles(files),
      manifest,
      fonts: NO_FONTS,
      existingFonts: new Map(),
      decisions: decide([['template:page', 'bake']]),
      now: NOW,
    })
    expect(second.writes).toEqual([])
  })

  it('rethrows an invalid theme.json as a BakeError', async () => {
    await expect(async () => prepareBake(await input({ themeJson: '{ nope' }))).rejects.toThrow(
      BakeError
    )
    await expect(async () => prepareBake(await input({ themeJson: '{ nope' }))).rejects.toThrow(
      /theme\.json is not valid JSON/
    )
  })

  it('throws when a handled item has no file state', async () => {
    const files = toFiles(BAKE_FILES)
    files.delete('templates/page.html')
    await expect(async () => prepareBake(await input({ files }))).rejects.toThrow(
      'internal: no file state for templates/page.html'
    )
  })

  it('refuses a clear when the theme has no file', async () => {
    const out = prepareBake(
      await input({
        decisions: decide([['template:landing', 'clear']]),
        files: toFiles({ ...BAKE_FILES, 'templates/landing.html': '' }).set(
          'templates/landing.html',
          null
        ),
      })
    )
    expect(out.refused).toEqual([
      {
        key: 'template:landing',
        reason: 'clearing would leave no copy (the theme has no templates/landing.html)',
      },
    ])
    expect(out.writes).toEqual([])
  })

  it('keeps earlier manifest state through a partial run', async () => {
    let prior = recordItem({ version: 1, environments: {} }, 'prod', 'part:footer', {
      dbHash: 'a',
      fileHash: 'b',
      bakedAt: 'x',
      resolution: 'bake',
    })
    prior = recordItem(prior, 'local', 'part:footer', {
      dbHash: 'c',
      fileHash: 'd',
      bakedAt: 'x',
      resolution: 'bake',
    })
    prior = recordMenu(prior, 'local', 3, 'h', 'parts/footer.html')
    prior = queueClear(prior, 'local', 'part:footer', 'c')
    prior = setOpenFlags(prior, 'local', 'part:footer', [
      { kind: 'menu', line: 2, detail: 'menu 3' },
    ])
    const out = prepareBake(
      await input({ manifest: prior, decisions: decide([['template:page', 'bake']]) })
    )
    expect(out.manifest.environments.prod).toEqual(prior.environments.prod)
    const env = out.manifest.environments.local
    expect(env.items['part:footer']).toEqual(prior.environments.local.items['part:footer'])
    expect(env.menus['3']).toEqual({ hash: 'h', inlinedInto: ['parts/footer.html'] })
    expect(env.pendingClear.map((c) => c.key).sort()).toEqual(['part:footer', 'template:page'])
    expect(env.openFlags).toContainEqual({
      key: 'part:footer',
      kind: 'menu',
      line: 2,
      detail: 'menu 3',
    })
  })
})

describe('prepareBake: Global Styles and fonts', () => {
  const INTER_400 = 'assets/fonts/inter-400.woff2'
  const INTER_700 = 'assets/fonts/inter-700.woff2'
  const LORA_400 = 'assets/fonts/lora-400.woff2'

  interface StylesCase {
    snapshot?: SiteSnapshot
    themeJson?: string | null
    files?: Record<string, string>
    decisions?: Map<string, Resolution>
    manifest?: BakeManifest | null
    bytes?: Record<string, Buffer | Error>
    existingFonts?: Map<string, Buffer>
    /** `file:./` srcs whose file the theme has (existingThemeFontSources). */
    themeFiles?: string[]
    /** Design token files, written to the theme folder too. */
    tokenFiles?: TokenFile[]
  }

  /** Plans against a real theme folder, works out the font needs, then prepares the bake. */
  async function stylesCase(c: StylesCase = {}) {
    const snapshot = c.snapshot ?? stylesSnapshot
    const themeJson = c.themeJson === undefined ? STYLES_THEME_JSON : c.themeJson
    const onDisk: Record<string, string> = { ...c.files }
    // buildPlan needs a theme.json whenever the site has Global Styles.
    onDisk['theme.json'] = themeJson ?? STYLES_THEME_JSON
    for (const t of c.tokenFiles ?? []) onDisk[t.path] = t.text
    const plan = await planFor(snapshot, onDisk, c.manifest ?? null, committedAt)
    const decisions = c.decisions ?? decide([['styles', 'bake']])
    const files = new Map<string, string | null>(Object.entries(c.files ?? {}))
    for (const it of plan.items) {
      if (it.kind !== 'styles' && !files.has(it.file)) files.set(it.file, null)
    }
    const fontPlan = fontNeeds({
      plan,
      snapshot,
      decisions,
      files,
      themeJson,
      themeFiles: c.themeFiles,
    })
    const bytes = new Map<string, Buffer | Error>()
    for (const copy of fontPlan.copies) {
      bytes.set(copy.relPath, c.bytes?.[copy.relPath] ?? fontBytes(path.basename(copy.relPath)))
    }
    const out = prepareBake({
      plan,
      snapshot,
      themeJson,
      files,
      manifest: c.manifest ?? null,
      decisions,
      fonts: { plan: fontPlan, bytes },
      existingFonts: c.existingFonts ?? new Map(),
      now: NOW,
      tokenFiles: c.tokenFiles,
    })
    return { plan, out, fontPlan }
  }

  describe('design tokens', () => {
    const COLOR_TOKENS = {
      path: 'tokens/color.json',
      text: `{
  "color": {
    "$type": "color",
    "primary": { "$value": "#000000", "$description": "Primary" },
    "secondary": { "$value": "#666666", "$description": "Secondary" }
  }
}
`,
    }
    const FONT_TOKENS = {
      path: 'tokens/typography.json',
      text: `{
  "fontFamily": {
    "$type": "fontFamily",
    "system": { "$value": "system-ui, sans-serif", "$description": "System" }
  }
}
`,
    }

    it('writes token-owned preset changes to the token files and regenerates theme.json', async () => {
      const { plan, out } = await stylesCase({ tokenFiles: [COLOR_TOKENS, FONT_TOKENS] })
      const styles = plan.items.find((i) => i.key === 'styles')
      expect(styles?.tokenFiles).toEqual(['tokens/color.json', 'tokens/typography.json'])

      expect(out.writes.map((w) => w.relPath)).toEqual([
        INTER_400,
        INTER_700,
        'tokens/color.json',
        'tokens/typography.json',
        'theme.json',
        MANIFEST_FILE,
      ])
      expect(textOf(out.writes, 'tokens/color.json')).toBe(`{
  "color": {
    "$type": "color",
    "primary": { "$value": "#123456", "$description": "Primary" },
    "secondary": { "$value": "#666666", "$description": "Secondary" },
    "custom-brand": {
      "$value": "#abcdef",
      "$description": "Brand"
    }
  }
}
`)
      const fonts = JSON.parse(textOf(out.writes, 'tokens/typography.json'))
      expect(fonts.fontFamily.inter.$value).toBe('Inter, sans-serif')
      expect(fonts.fontFamily.inter.$extensions['org.wordpress'].fontFace).toHaveLength(2)
      expect(out.tokens.changed).toEqual([
        'color.primary',
        'color.custom-brand',
        'fontFamily.inter',
      ])
      expect(out.tokens.conflicts).toEqual([])

      const json = JSON.parse(textOf(out.writes, 'theme.json'))
      expect(json.settings.color.palette).toEqual([
        { name: 'Primary', slug: 'primary', color: '#123456' },
        { name: 'Secondary', slug: 'secondary', color: '#666666' },
        { name: 'Brand', slug: 'custom-brand', color: '#abcdef' },
      ])
      expect(json.settings.typography.fontFamilies.map((f: { slug: string }) => f.slug)).toEqual([
        'system',
        'inter',
      ])
      // The manifest hash is taken from the theme.json that is written.
      expect(out.manifest.environments.local.items.styles.fileHash).toBe(stylesFileHash(json))
    })

    it('reports an aliased token instead of overwriting it, and theme.json keeps the token value', async () => {
      const aliased = {
        path: 'tokens/color.json',
        text: JSON.stringify(
          {
            base: { black: { $type: 'color', $value: '#000000' } },
            color: {
              $type: 'color',
              primary: { $value: '{base.black}', $description: 'Primary' },
              secondary: { $value: '#666666', $description: 'Secondary' },
            },
          },
          null,
          2
        ),
      }
      const { plan, out } = await stylesCase({ tokenFiles: [aliased] })
      expect(plan.items.find((i) => i.key === 'styles')?.tokenConflicts).toEqual([
        expect.objectContaining({ path: 'color.primary', file: 'tokens/color.json' }),
      ])
      expect(out.tokens.conflicts).toEqual([
        expect.objectContaining({ path: 'color.primary', file: 'tokens/color.json' }),
      ])
      const color = JSON.parse(textOf(out.writes, 'tokens/color.json')).color
      expect(color.primary.$value).toBe('{base.black}')
      expect(color['custom-brand'].$value).toBe('#abcdef')
      const json = JSON.parse(textOf(out.writes, 'theme.json'))
      expect(json.settings.color.palette[0]).toEqual({
        name: 'Primary',
        slug: 'primary',
        color: '#000000',
      })
    })

    it('leaves a theme without tokens as before', async () => {
      const { plan, out } = await stylesCase()
      expect(plan.items.find((i) => i.key === 'styles')?.tokenFiles).toBeUndefined()
      expect(out.tokens.writes).toEqual([])
      expect(out.writes.some((w) => w.relPath.startsWith('tokens/'))).toBe(false)
    })
  })

  it('bakes the styles: font files first, the merged theme.json, then the manifest', async () => {
    const { out } = await stylesCase({
      snapshot: { ...stylesSnapshot, styleVariation: 'Midnight' },
    })
    expect(out.writes.map((w) => w.relPath)).toEqual([
      INTER_400,
      INTER_700,
      'theme.json',
      MANIFEST_FILE,
    ])
    expect(bytesOf(out.writes, INTER_400).equals(fontBytes('inter-400.woff2'))).toBe(true)
    expect(bytesOf(out.writes, INTER_700).equals(fontBytes('inter-700.woff2'))).toBe(true)

    const text = textOf(out.writes, 'theme.json')
    const json = JSON.parse(text)
    expect(json.settings.color.palette).toEqual([
      { slug: 'primary', color: '#123456', name: 'Primary' },
      { slug: 'secondary', color: '#666666', name: 'Secondary' },
      { slug: 'custom-brand', color: '#abcdef', name: 'Brand' },
    ])
    const families = json.settings.typography.fontFamilies
    expect(families.map((f: { slug: string }) => f.slug)).toEqual(['system', 'inter'])
    expect(families[1].fontFace.map((f: { src: string[] }) => f.src)).toEqual([
      ['file:./assets/fonts/inter-400.woff2'],
      ['file:./assets/fonts/inter-700.woff2'],
    ])
    expect(json.styles).toEqual({
      color: { text: '#222222' },
      typography: { fontFamily: 'var:preset|font-family|inter' },
    })
    expect(text).not.toMatch(/mono/i)
    expect(text).not.toContain('http')

    const user = userStyles(STYLES_RECORD)!
    const env = out.manifest.environments.local
    expect(env.items.styles).toEqual({
      dbHash: stylesDbHash(user),
      fileHash: stylesFileHash(json),
      bakedAt: NOW,
      resolution: 'bake',
    })
    expect(env.pendingClear).toEqual([{ key: 'styles', dbHash: stylesDbHash(user) }])
    expect(JSON.parse(textOf(out.writes, MANIFEST_FILE))).toEqual(
      JSON.parse(JSON.stringify(out.manifest))
    )

    expect(out.summary).toEqual([
      { key: 'styles', resolution: 'bake', file: 'theme.json', inlinedMenus: [], flags: [] },
    ])
    expect(out.fonts).toEqual([INTER_400, INTER_700])
    expect(out.fontFlags).toEqual([])
    expect(out.unusedFonts).toEqual(['mono'])
    expect(out.reported).toEqual([])
    expect(out.styleVariation).toBe('Midnight')
    expect(out.refused).toEqual([])
  })

  it('reports default presets the merge cannot write', async () => {
    const record = JSON.parse(STYLES_RECORD)
    record.settings.color.palette.default = [{ slug: 'black', color: '#000', name: 'Black' }]
    const { out } = await stylesCase({
      snapshot: {
        ...stylesSnapshot,
        globalStyles: { content: JSON.stringify(record), modifiedGmt: '2026-11-20T12:00:00Z' },
      },
    })
    expect(out.reported).toEqual([
      {
        path: 'settings.color.palette.default',
        reason: 'theme.json cannot change WordPress default presets',
      },
    ])
  })

  it('keeps remote font sources out of block-level fontFamilies', async () => {
    const remote = (slug: string) => ({
      slug,
      name: slug,
      fontFamily: `${slug}, monospace`,
      fontFace: [
        {
          fontFamily: slug,
          fontWeight: '400',
          fontStyle: 'normal',
          src: [`https://fonts.example.net/${slug}.woff2`],
        },
      ],
    })
    const record = JSON.parse(STYLES_RECORD)
    record.settings.blocks = {
      'core/code': {
        typography: { fontFamilies: { custom: [remote('codefont'), remote('spare')] } },
      },
    }
    record.styles.blocks = {
      'core/code': { typography: { fontFamily: 'var:preset|font-family|codefont' } },
    }
    const { out } = await stylesCase({
      snapshot: {
        ...stylesSnapshot,
        globalStyles: { content: JSON.stringify(record), modifiedGmt: '2026-11-20T12:00:00Z' },
      },
    })
    const text = textOf(out.writes, 'theme.json')
    expect(text).not.toContain('http')
    const block = JSON.parse(text).settings.blocks['core/code'].typography.fontFamilies
    expect(block.map((f: { slug: string }) => f.slug)).toEqual(['codefont'])
    expect(block[0].fontFace[0].src).toEqual(['file:./assets/fonts/codefont-400-normal.woff2'])
    expect(out.fonts).toContain('assets/fonts/codefont-400-normal.woff2')
    expect(out.unusedFonts).toContain('spare')
  })

  it('a font that fails to copy is flagged and left out; the styles still bake', async () => {
    const { out } = await stylesCase({ bytes: { [INTER_700]: new Error('download timed out') } })
    expect(out.writes.map((w) => w.relPath)).toEqual(['theme.json', MANIFEST_FILE])
    const text = textOf(out.writes, 'theme.json')
    const json = JSON.parse(text)
    expect(json.settings.color.palette[0].color).toBe('#123456')
    expect(json.settings.typography.fontFamilies.map((f: { slug: string }) => f.slug)).toEqual([
      'system',
    ])
    expect(text).not.toContain('http')
    expect(out.fontFlags).toEqual([
      {
        kind: 'font',
        slug: 'inter',
        detail: expect.stringContaining('assets/fonts/inter-700.woff2: download timed out'),
      },
    ])
    expect(out.fontFlags[0].detail).toContain('still reference var:preset|font-family|inter')
    expect(out.fonts).toEqual([])
    expect(out.summary.map((s) => s.key)).toEqual(['styles'])
    expect(out.manifest.environments.local.items.styles.resolution).toBe('bake')
  })

  it('flags URLs in the record, records them as open styles flags, and clears them once gone', async () => {
    const bg = 'https://example.com/wp-content/uploads/2026/01/bg.jpg'
    const record = JSON.parse(STYLES_RECORD)
    record.styles.background = { backgroundImage: { url: bg, id: 7 } }
    record.styles.css = '@import url("https://cdn.example.net/x.css");'
    const snapshot: SiteSnapshot = {
      ...stylesSnapshot,
      globalStyles: { content: JSON.stringify(record), modifiedGmt: NOW },
    }
    const { out } = await stylesCase({ snapshot })
    const flags = out.summary.find((s) => s.key === 'styles')!.flags
    expect(flags.map((f) => [f.kind, f.detail])).toEqual([
      ['uploads-url', bg],
      ['remote-url', 'https://cdn.example.net/x.css'],
    ])
    // Flagged, not rewritten: theme.json keeps the URL as the record has it.
    expect(textOf(out.writes, 'theme.json')).toContain(bg)
    const open = out.manifest.environments.local.openFlags.filter((f) => f.key === 'styles')
    expect(open.map((f) => f.kind)).toEqual(['uploads-url', 'remote-url'])

    const { out: again } = await stylesCase({ manifest: out.manifest })
    expect(again.manifest.environments.local.openFlags.filter((f) => f.key === 'styles')).toEqual(
      []
    )
  })

  it('keeps a variation font from the theme as the record holds it (string src, extra keys)', async () => {
    const record = JSON.parse(STYLES_RECORD)
    const vari = {
      slug: 'vari',
      name: 'Vari',
      fontFamily: 'Vari, serif',
      fontFace: [
        {
          fontFamily: 'Vari',
          fontWeight: '400',
          fontStyle: 'normal',
          fontDisplay: 'swap',
          src: 'file:./assets/fonts/vari/Vari.woff2',
        },
      ],
    }
    record.settings.typography.fontFamilies.theme = [vari]
    record.styles.elements = {
      heading: { typography: { fontFamily: 'var:preset|font-family|vari' } },
    }
    const snapshot: SiteSnapshot = {
      ...stylesSnapshot,
      globalStyles: { content: JSON.stringify(record), modifiedGmt: NOW },
    }
    const { out } = await stylesCase({
      snapshot,
      themeFiles: ['file:./assets/fonts/vari/Vari.woff2'],
    })
    const json = JSON.parse(textOf(out.writes, 'theme.json'))
    const families = json.settings.typography.fontFamilies
    expect(families.find((f: { slug: string }) => f.slug === 'vari')).toEqual(vari)
    expect(out.fontFlags).toEqual([])
  })

  it('never overwrites a theme font with different bytes; identical bytes are not rewritten', async () => {
    const different = await stylesCase({
      existingFonts: new Map([[INTER_400, Buffer.from('a committed font')]]),
    })
    expect(different.out.writes.map((w) => w.relPath)).toEqual(['theme.json', MANIFEST_FILE])
    expect(different.out.fontFlags).toEqual([
      {
        kind: 'font',
        slug: 'inter',
        detail: expect.stringContaining('assets/fonts/inter-400.woff2 already exists'),
      },
    ])
    const families = JSON.parse(textOf(different.out.writes, 'theme.json')).settings.typography
      .fontFamilies
    expect(families.map((f: { slug: string }) => f.slug)).toEqual(['system'])

    const same = await stylesCase({
      existingFonts: new Map([[INTER_400, fontBytes('inter-400.woff2')]]),
    })
    expect(same.out.writes.map((w) => w.relPath)).toEqual([INTER_700, 'theme.json', MANIFEST_FILE])
    expect(same.out.fontFlags).toEqual([])
    expect(same.out.fonts).toEqual([INTER_700])
    expect(textOf(same.out.writes, 'theme.json')).toContain('file:./assets/fonts/inter-400.woff2')
  })

  it('refuses the styles item without a theme.json, or with a version other than 3', async () => {
    const none = await stylesCase({ themeJson: null })
    expect(none.out.refused).toEqual([
      { key: 'styles', reason: expect.stringContaining('bake never creates theme.json') },
    ])
    expect(none.out.writes.map((w) => w.relPath)).not.toContain('theme.json')
    expect(none.out.manifest.environments.local).toBeUndefined()

    const v2 = await stylesCase({ themeJson: '{\n  "version": 2\n}\n' })
    expect(v2.out.refused).toEqual([
      { key: 'styles', reason: 'styles bake needs theme.json version 3' },
    ])
    expect(v2.out.writes.map((w) => w.relPath)).not.toContain('theme.json')
    expect(v2.out.fontFlags.map((f) => f.slug)).toEqual(['inter'])
  })

  it('records a styles clear or skip like a part', async () => {
    const user = userStyles(STYLES_RECORD)!
    const fileHash = stylesFileHash(JSON.parse(STYLES_THEME_JSON))
    const cleared = await stylesCase({ decisions: decide([['styles', 'clear']]) })
    expect(cleared.out.manifest.environments.local.items.styles).toEqual({
      dbHash: stylesDbHash(user),
      fileHash,
      bakedAt: NOW,
      resolution: 'clear',
    })
    expect(cleared.out.manifest.environments.local.pendingClear).toEqual([
      { key: 'styles', dbHash: stylesDbHash(user) },
    ])
    expect(cleared.out.writes.map((w) => w.relPath)).toEqual([MANIFEST_FILE])
    expect(cleared.fontPlan.copies).toEqual([])

    const prior = queueClear({ version: 1, environments: {} }, 'local', 'styles', 'old')
    const skipped = await stylesCase({ decisions: decide([['styles', 'skip']]), manifest: prior })
    expect(skipped.out.manifest.environments.local.items.styles.resolution).toBe('skip')
    expect(skipped.out.manifest.environments.local.pendingClear).toEqual([])
  })

  it('copies the fonts a baked template uses, without a styles item', async () => {
    const landing = '<!-- wp:paragraph {"fontFamily":"lora"} --><p>Hi</p><!-- /wp:paragraph -->'
    const snapshot: SiteSnapshot = {
      ...bakeSnapshot,
      templates: [{ ...item('wp_template', 'landing', landing, NOW), title: 'Landing' }],
      fonts: [LORA],
    }
    const decisions = decide([['template:landing', 'bake']])
    const withJson = await stylesCase({ snapshot, themeJson: BAKE_THEME_JSON, decisions })
    expect(withJson.out.writes.map((w) => w.relPath)).toEqual([
      LORA_400,
      'templates/landing.html',
      'theme.json',
      MANIFEST_FILE,
    ])
    const json = JSON.parse(textOf(withJson.out.writes, 'theme.json'))
    expect(json.settings.typography.fontFamilies).toEqual([
      {
        slug: 'lora',
        name: 'Lora',
        fontFamily: 'Lora, serif',
        fontFace: [
          {
            fontFamily: 'Lora',
            fontWeight: '400',
            fontStyle: 'normal',
            src: ['file:./assets/fonts/lora-400.woff2'],
          },
        ],
      },
    ])
    expect(json.customTemplates).toEqual([{ name: 'landing', title: 'Landing' }])
    expect(withJson.out.fonts).toEqual([LORA_400])

    const noJson = await stylesCase({ snapshot, themeJson: null, decisions })
    expect(noJson.out.writes.map((w) => w.relPath)).toEqual([
      LORA_400,
      'templates/landing.html',
      MANIFEST_FILE,
    ])
    expect(noJson.out.fontFlags).toEqual([
      {
        kind: 'font',
        slug: 'lora',
        detail: expect.stringContaining('add this fontFamilies entry to theme.json'),
      },
    ])
    expect(noJson.out.fontFlags[0].detail).toContain('"slug":"lora"')
    expect(noJson.out.fonts).toEqual([LORA_400])
  })

  it('run twice: styles and fonts are in step, and nothing is left to copy', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-styles-'))
    dirs.push(dir)
    const writeAll = (writes: FileWrite[]) => {
      for (const w of writes) fs.outputFileSync(path.join(dir, w.relPath), w.content)
    }
    const plan = (snapshot: SiteSnapshot, manifest: BakeManifest) =>
      buildPlan({ environment: 'local', themeDir: dir, snapshot, manifest, committedAt })

    fs.outputFileSync(path.join(dir, 'theme.json'), STYLES_THEME_JSON)
    const { out } = await stylesCase()
    writeAll(out.writes)
    const second = await plan(stylesSnapshot, out.manifest)
    expect(second.items.find((i) => i.key === 'styles')?.classification.status).toBe('in-step')
    expect(second.fonts).toEqual({ needed: [], unused: ['mono'] })
    expect(second.driftCount).toBe(0)

    // A later template bake that adds a font keeps the styles item in step.
    const landing = '<!-- wp:paragraph {"fontFamily":"lora"} --><p>Hi</p><!-- /wp:paragraph -->'
    const snapshot: SiteSnapshot = {
      ...stylesSnapshot,
      templates: [{ ...item('wp_template', 'landing', landing, NOW), title: 'Landing' }],
      fonts: [...stylesSnapshot.fonts, LORA],
    }
    const third = await plan(snapshot, out.manifest)
    expect(third.fonts.needed).toEqual([LORA_400])
    const decisions = decide([['template:landing', 'bake']])
    const files = new Map<string, string | null>([['templates/landing.html', null]])
    const themeJson = fs.readFileSync(path.join(dir, 'theme.json'), 'utf8')
    const fontPlan = fontNeeds({ plan: third, snapshot, decisions, files, themeJson })
    const next = prepareBake({
      plan: third,
      snapshot,
      themeJson,
      files,
      manifest: out.manifest,
      decisions,
      fonts: { plan: fontPlan, bytes: new Map([[LORA_400, fontBytes('lora-400.woff2')]]) },
      existingFonts: new Map(),
      now: NOW,
    })
    writeAll(next.writes)
    const fourth = await plan(snapshot, next.manifest)
    expect(fourth.items.find((i) => i.key === 'styles')?.classification.status).toBe('in-step')
    expect(fourth.fonts.needed).toEqual([])
    expect(fourth.driftCount).toBe(0)
  })

  it('a font added while styles are not handled keeps the styles hash current', async () => {
    const landing = '<!-- wp:paragraph {"fontFamily":"lora"} --><p>Hi</p><!-- /wp:paragraph -->'
    const withLanding = (record: string): SiteSnapshot => ({
      ...stylesSnapshot,
      templates: [{ ...item('wp_template', 'landing', landing, NOW), title: 'Landing' }],
      globalStyles: { content: record, modifiedGmt: '2026-11-20T12:00:00Z' },
      fonts: [...stylesSnapshot.fonts, LORA],
    })
    const edited = JSON.parse(STYLES_RECORD)
    edited.styles.color = { text: '#333333' }

    for (const [label, snapshot, only] of [
      ['styles left out with --only templates', withLanding(STYLES_RECORD), ['templates']],
      ['styles unresolved', withLanding(JSON.stringify(edited)), undefined],
    ] as const) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-styles-'))
      dirs.push(dir)
      fs.outputFileSync(path.join(dir, 'theme.json'), STYLES_THEME_JSON)
      const { out } = await stylesCase()
      for (const w of out.writes) fs.outputFileSync(path.join(dir, w.relPath), w.content)

      const before = await buildPlan({
        environment: 'local',
        themeDir: dir,
        snapshot,
        manifest: out.manifest,
        only: only ? [...only] : undefined,
        committedAt,
      })
      const stylesBefore = before.items.find((i) => i.key === 'styles')?.classification.status
      expect(stylesBefore, label).toBe(only ? undefined : 'bake')
      const decisions = decide([['template:landing', 'bake']]) // styles: no decision
      const themeJson = fs.readFileSync(path.join(dir, 'theme.json'), 'utf8')
      const files = await themeBlockFiles(dir)
      const blockFiles = new Map<string, string | null>(files)
      blockFiles.set('templates/landing.html', null)
      const fontPlan = fontNeeds({
        plan: before,
        snapshot,
        decisions,
        files: blockFiles,
        themeJson,
      })
      expect(
        fontPlan.copies.map((c) => c.relPath),
        label
      ).toEqual([LORA_400])
      const next = prepareBake({
        plan: before,
        snapshot,
        themeJson,
        files: blockFiles,
        manifest: out.manifest,
        decisions,
        fonts: { plan: fontPlan, bytes: new Map([[LORA_400, fontBytes('lora-400.woff2')]]) },
        existingFonts: new Map(),
        now: NOW,
      })
      expect(textOf(next.writes, 'theme.json'), label).toContain('lora-400.woff2')
      for (const w of next.writes) fs.outputFileSync(path.join(dir, w.relPath), w.content)

      const after = await buildPlan({
        environment: 'local',
        themeDir: dir,
        snapshot,
        manifest: next.manifest,
        committedAt,
      })
      expect(after.items.find((i) => i.key === 'styles')?.classification.status, label).toBe(
        only ? 'in-step' : 'bake'
      )
      expect(after.fonts.needed, label).toEqual([])
    }
  })
})
