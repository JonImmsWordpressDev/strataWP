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
  driftCount: 2,
  warnings: [],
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

  it('labels plugin templates', () => {
    const text = formatPlanText({
      ...plan,
      items: [{ ...plan.items[0], plugin: 'example-plugin' }],
      driftCount: 1,
    })
    expect(text).toContain('(plugin template (example-plugin))')
    expect(formatPlanText(plan)).not.toContain('plugin template')
  })
})
