import { describe, expect, it } from 'vitest'
import { formatPlanText } from '../format'
import type { BakePlan } from '../plan'

const plan: BakePlan = {
  environment: 'production',
  theme: 'example-theme',
  site: { homeUrl: 'https://example.com', wpVersion: '6.7.1', activeStylesheet: 'example-theme' },
  items: [
    {
      key: 'part:sidebar',
      kind: 'part',
      slug: 'sidebar',
      file: 'parts/sidebar.html',
      classification: {
        status: 'bake',
        basis: 'manifest',
        suggested: false,
        reason: 'database changed since last bake',
      },
      dbModifiedGmt: '2026-11-20T12:00:00Z',
      fileCommittedAt: null,
      references: [{ kind: 'image', line: 12, detail: 'image 4', fixable: false }],
      origin: null,
      plugin: null,
    },
    {
      key: 'template:archive',
      kind: 'template',
      slug: 'archive',
      file: 'templates/archive.html',
      classification: {
        status: 'conflict',
        basis: 'manifest',
        suggested: false,
        reason: 'both changed since last bake',
      },
      dbModifiedGmt: '2026-11-20T12:00:00Z',
      fileCommittedAt: null,
      references: [],
      origin: null,
      plugin: null,
    },
    {
      key: 'template:home',
      kind: 'template',
      slug: 'home',
      file: 'templates/home.html',
      classification: {
        status: 'in-step',
        basis: 'equal',
        suggested: false,
        reason: 'database and file match',
      },
      dbModifiedGmt: '2026-11-20T12:00:00Z',
      fileCommittedAt: null,
      references: [],
      origin: null,
      plugin: null,
    },
  ],
  notBaked: [],
  otherThemes: [],
  openMenus: [],
  openFlags: [],
  driftCount: 2,
  warnings: [],
  fonts: { needed: [], unused: [] },
  styleVariation: null,
}

describe('formatPlanText', () => {
  it('prints flags, in-step count and drift without colour codes', () => {
    const text = formatPlanText(plan)
    expect(text).toContain('⚑ image 4 from the media library (line 12)')
    expect(text).toContain('1 in step')
    expect(text).toContain('→ CONFLICT')
    expect(text).toContain('Drift: 2 item(s) differ from the theme.')
    // eslint-disable-next-line no-control-regex
    expect(text).not.toMatch(/\u001b/)
  })

  it('labels remote and own-site URLs that are flagged, not fixed', () => {
    const text = formatPlanText({
      ...plan,
      items: [
        {
          ...plan.items[0],
          references: [
            {
              kind: 'remote-url',
              line: 1,
              detail: 'https://cdn.example.net/a.css',
              fixable: false,
            },
            { kind: 'site-url', line: 1, detail: 'https://example.com/a.png', fixable: false },
          ],
        },
      ],
      driftCount: 1,
    })
    expect(text).toContain('⚑ remote URL https://cdn.example.net/a.css (line 1)')
    expect(text).toContain('⚑ https://example.com/a.png only exists on this site (line 1)')
  })

  it('labels plugin templates', () => {
    const text = formatPlanText({
      ...plan,
      items: [{ ...plan.items[0], plugin: 'example-plugin' }],
      driftCount: 1,
    })
    expect(text).toContain('(plugin template (example-plugin))')
    expect(formatPlanText(plan)).not.toContain('plugin template')
  })

  it('prints open flags with their file lines, without changing the drift count', () => {
    const text = formatPlanText({
      ...plan,
      openFlags: [
        {
          key: 'part:header',
          file: 'parts/header.html',
          kind: 'menu',
          line: 3,
          detail: 'menu 12',
        },
        {
          key: 'part:header',
          file: 'parts/header.html',
          kind: 'uploads-url',
          line: 7,
          detail: 'https://example.com/wp-content/uploads/a.png',
        },
      ],
    })
    expect(text).toContain(
      [
        'Open flags (still site-specific in the theme):',
        '  parts/header.html line 3: menu menu 12',
        '  parts/header.html line 7: uploads-url https://example.com/wp-content/uploads/a.png',
      ].join('\n')
    )
    expect(text).toContain('Drift: 2 item(s) differ from the theme.')
    expect(formatPlanText(plan)).not.toContain('Open flags')
  })

  it('prints the menu a refresh will re-inline next to the item', () => {
    const [first, ...rest] = plan.items
    const text = formatPlanText({
      ...plan,
      items: [{ ...first, refreshMenus: [6] }, ...rest],
    })
    expect(text).toContain('(refresh menu 6)')
  })

  it('says bake cannot refresh an edited menu yet', () => {
    const text = formatPlanText({
      ...plan,
      openMenus: [{ id: 6, title: 'Main menu', inlinedInto: ['parts/header.html'] }],
    })
    expect(text).toContain(
      `menu 6 "Main menu" (inlined into parts/header.html): menu edited since it was inlined; bake can't refresh it yet. Edit the part in the Site Editor, then re-run bake.`
    )
    expect(text).not.toContain('re-inline')
  })

  it('prints the active style variation and the fonts, without counting them as drift', () => {
    const text = formatPlanText({
      ...plan,
      styleVariation: 'Midnight',
      fonts: {
        needed: ['assets/fonts/inter-400.woff2', 'assets/fonts/inter-700.woff2'],
        unused: ['mono'],
      },
    })
    expect(text).toContain('style variation "Midnight" was active')
    expect(text).toContain(
      'Fonts to copy:\n  assets/fonts/inter-400.woff2\n  assets/fonts/inter-700.woff2'
    )
    expect(text).toContain('Unused installed fonts:\n  mono')
    expect(text).toContain('Drift: 2 item(s) differ from the theme.')

    const plain = formatPlanText(plan)
    expect(plain).not.toContain('style variation')
    expect(plain).not.toContain('Fonts to copy')
    expect(plain).not.toContain('Unused installed fonts')
  })
})
