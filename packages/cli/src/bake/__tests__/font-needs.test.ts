import { describe, expect, it } from 'vitest'
import { fontNeeds, withoutFontFamilies } from '../font-needs'
import type { BakePlan, PlanItem } from '../plan'
import type { Resolution } from '../prepare'
import type { SiteSnapshot } from '../reader'
import { item } from './fixtures/snapshot'
import { INTER, LORA, MONO, STYLES_RECORD, bakeSnapshot } from './fixtures/bake'

const T = '2026-11-20T12:00:00Z'

function planItem(key: string, kind: PlanItem['kind'], slug: string | null): PlanItem {
  return {
    key,
    kind,
    slug,
    file:
      kind === 'styles'
        ? 'theme.json'
        : `${kind === 'template' ? 'templates' : 'parts'}/${slug}.html`,
    classification: { status: 'bake', basis: 'manifest', suggested: false, reason: 'because' },
    dbModifiedGmt: T,
    fileCommittedAt: null,
    references: [],
    origin: null,
    plugin: null,
  }
}

function planOf(...items: PlanItem[]): BakePlan {
  return {
    environment: 'local',
    theme: 'example-theme',
    site: bakeSnapshot.site,
    items,
    notBaked: [],
    otherThemes: [],
    openMenus: [],
    openFlags: [],
    driftCount: items.length,
    warnings: [],
    fonts: { needed: [], unused: [] },
    styleVariation: null,
  }
}

const uses = (slug: string) => `<!-- wp:paragraph {"fontFamily":"${slug}"} /-->`

describe('withoutFontFamilies', () => {
  it('drops fontFamilies definitions at the top level and under blocks, and copies', () => {
    const input = {
      settings: {
        typography: { fontFamilies: [{ slug: 'a' }], fontSizes: [] },
        blocks: { 'core/code': { typography: { fontFamilies: [{ slug: 'b' }] } } },
      },
      styles: { typography: { fontFamily: 'var:preset|font-family|a' } },
    }
    expect(withoutFontFamilies(input)).toEqual({
      settings: {
        typography: { fontSizes: [] },
        blocks: { 'core/code': { typography: {} } },
      },
      styles: { typography: { fontFamily: 'var:preset|font-family|a' } },
    })
    expect(input.settings.typography.fontFamilies).toEqual([{ slug: 'a' }])
  })
})

describe('fontNeeds', () => {
  it('counts the styles record only when it is baked, never its own definitions', async () => {
    const record = JSON.parse(STYLES_RECORD)
    // A lowercase face family name in a definition must not count as a use (Ruling F).
    record.settings.typography.fontFamilies.custom[1].fontFace[0].fontFamily = 'mono'
    const snapshot: SiteSnapshot = {
      ...bakeSnapshot,
      templates: [],
      globalStyles: { content: JSON.stringify(record), modifiedGmt: T },
      fonts: [INTER, MONO],
    }
    const plan = planOf(planItem('styles', 'styles', null))
    const baked = fontNeeds({
      plan,
      snapshot,
      decisions: new Map<string, Resolution>([['styles', 'bake']]),
      files: {},
      themeJson: '{"version":3}',
    })
    expect(baked.copies.map((c) => c.relPath)).toEqual([
      'assets/fonts/inter-400.woff2',
      'assets/fonts/inter-700.woff2',
    ])
    expect(baked.unused).toEqual(['mono'])

    const skipped = fontNeeds({
      plan,
      snapshot,
      decisions: new Map<string, Resolution>([['styles', 'skip']]),
      files: {},
      themeJson: '{"version":3}',
    })
    expect(skipped.copies).toEqual([])
    expect(skipped.unused).toEqual(['inter', 'mono'])
  })

  it('reads theme files, but a file being baked counts with its database content', () => {
    const snapshot: SiteSnapshot = {
      ...bakeSnapshot,
      templates: [item('wp_template', 'page', uses('lora'), T)],
      globalStyles: null,
      fonts: [LORA, MONO, INTER],
    }
    const plan = planOf(planItem('template:page', 'template', 'page'))
    const files = new Map<string, string | null>([
      ['templates/page.html', uses('mono')],
      ['parts/footer.html', uses('inter')],
    ])
    const baked = fontNeeds({
      plan,
      snapshot,
      decisions: new Map<string, Resolution>([['template:page', 'bake']]),
      files,
      themeJson: null,
    })
    expect(baked.families.map((f) => f.slug)).toEqual(['inter', 'lora'])
    expect(baked.unused).toEqual(['mono'])

    const kept = fontNeeds({
      plan,
      snapshot,
      decisions: new Map<string, Resolution>([['template:page', 'clear']]),
      files,
      themeJson: null,
    })
    expect(kept.families.map((f) => f.slug)).toEqual(['inter', 'mono'])
    expect(kept.unused).toEqual(['lora'])
  })

  it("counts theme.json's own styles, and skips a family theme.json already carries", () => {
    const themeJson = JSON.stringify({
      version: 3,
      settings: {
        typography: {
          fontFamilies: [
            {
              slug: 'lora',
              name: 'Lora',
              fontFamily: 'Lora, serif',
              fontFace: [{ fontFamily: 'Lora', src: ['file:./assets/fonts/lora-400.woff2'] }],
            },
          ],
        },
      },
      styles: { typography: { fontFamily: 'var(--wp--preset--font-family--lora)' } },
    })
    const result = fontNeeds({
      plan: planOf(),
      snapshot: { ...bakeSnapshot, fonts: [LORA] },
      decisions: new Map(),
      files: {},
      themeJson,
    })
    expect(result.copies).toEqual([])
    expect(result.unused).toEqual([])
  })
})
