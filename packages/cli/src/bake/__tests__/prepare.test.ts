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
import { BAKE_DATES, BAKE_FILES, BAKE_THEME_JSON, bakeSnapshot } from './fixtures/bake'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))

const NOW = '2026-12-13T10:00:00Z'
const committedAt = async () => '2026-12-13T00:00:00+00:00'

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
    const write = (rel: string) => out.writes.find((w) => w.relPath === rel)!.content as string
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
    expect(JSON.parse(out.writes.at(-1)!.content as string)).toEqual(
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
    const json = JSON.parse(
      listed.writes.find((w) => w.relPath === 'theme.json')!.content as string
    )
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
    const json = JSON.parse(out.writes.find((w) => w.relPath === 'theme.json')!.content as string)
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

  it('ignores styles once and decisions for unknown items', async () => {
    const snapshot: SiteSnapshot = {
      ...bakeSnapshot,
      globalStyles: {
        content: '{"styles":{"color":{"text":"#111"}}}',
        modifiedGmt: '2026-11-20T12:00:00Z',
      },
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-prep-'))
    dirs.push(dir)
    fs.outputFileSync(path.join(dir, 'theme.json'), BAKE_THEME_JSON)
    const plan = await buildPlan({
      environment: 'local',
      themeDir: dir,
      snapshot,
      manifest: null,
      committedAt,
    })
    const out = prepareBake(
      await input({
        plan,
        snapshot,
        files: new Map(),
        decisions: decide([
          ['styles', 'bake'],
          ['template:nope', 'bake'],
        ]),
      })
    )
    expect(out.refused).toEqual([
      { key: 'styles', reason: expect.stringContaining('later bake phase') },
    ])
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
        files[w.relPath] = w.content as string
    }
    const manifest = JSON.parse(first.writes.at(-1)!.content as string) as BakeManifest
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
