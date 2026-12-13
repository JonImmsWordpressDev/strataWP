import { describe, expect, it } from 'vitest'
import { dropUnbakedFamilies, fontSlugsIn, planFonts } from '../fonts'
import type { SiteSnapshot } from '../reader'
import type { UserStyles } from '../styles'

type Fonts = SiteSnapshot['fonts']

const inter: Fonts[number] = {
  slug: 'inter',
  name: 'Inter',
  fontFamily: 'Inter, sans-serif',
  faces: [
    {
      fontWeight: '400',
      fontStyle: 'normal',
      src: 'https://site.test/fonts/inter-400.woff2',
      file: 'inter-400.woff2',
    },
    {
      fontWeight: '700',
      fontStyle: 'normal',
      src: 'https://site.test/fonts/inter-700.woff2',
      file: 'inter-700.woff2',
    },
  ],
}
const mono: Fonts[number] = {
  slug: 'mono',
  name: 'Mono',
  fontFamily: 'Mono, monospace',
  faces: [
    {
      fontWeight: '400',
      fontStyle: 'normal',
      src: 'https://site.test/fonts/mono.woff2',
      file: 'mono.woff2',
    },
  ],
}

function user(custom: unknown[], extra: Record<string, unknown> = {}): UserStyles {
  return { settings: { typography: { fontFamilies: { custom, ...extra } } } }
}

const lora = {
  slug: 'lora',
  name: 'Lora',
  fontFamily: 'Lora, serif',
  fontFace: [
    {
      fontFamily: 'Lora',
      fontWeight: '400',
      fontStyle: 'normal',
      src: 'https://fonts.example.com/lora.woff2',
    },
  ],
}

describe('fontSlugsIn', () => {
  it('finds slugs in the three preset forms', () => {
    const text = [
      '{"color":"var:preset|font-family|inter"}',
      'font-family: var(--wp--preset--font-family--heading);',
      '<!-- wp:paragraph {"fontFamily":"mono"} -->',
      'font-family: serif',
    ].join('\n')
    expect([...fontSlugsIn(text)].sort()).toEqual(['heading', 'inter', 'mono'])
  })
})

describe('planFonts', () => {
  it('copies each local face of a used Library font', () => {
    const plan = planFonts({
      snapshotFonts: [inter],
      user: null,
      usedText: ['var:preset|font-family|inter'],
      themeJson: null,
    })
    expect(plan.copies).toEqual([
      { relPath: 'assets/fonts/inter-400.woff2', from: { site: 'inter-400.woff2' } },
      { relPath: 'assets/fonts/inter-700.woff2', from: { site: 'inter-700.woff2' } },
    ])
    expect(plan.families).toHaveLength(1)
    expect(plan.families[0].fontFace[0].src).toEqual(['file:./assets/fonts/inter-400.woff2'])
    expect(plan.flags).toEqual([])
  })

  it('downloads a record-only family from its https src', () => {
    const plan = planFonts({
      snapshotFonts: [],
      user: user([lora]),
      usedText: ['var:preset|font-family|lora'],
      themeJson: null,
    })
    expect(plan.copies).toEqual([
      {
        relPath: 'assets/fonts/lora-400-normal.woff2',
        from: { url: 'https://fonts.example.com/lora.woff2' },
      },
    ])
    expect(plan.families[0].fontFace[0].src).toEqual(['file:./assets/fonts/lora-400-normal.woff2'])
  })

  it('prefers the Library file for a record family activated from the Library', () => {
    const activated = {
      ...lora,
      slug: 'inter',
      name: 'Inter',
      fontFace: [
        {
          fontFamily: 'Inter',
          fontWeight: '400',
          fontStyle: 'normal',
          src: ['https://site.test/fonts/inter-400.woff2'],
        },
      ],
    }
    const plan = planFonts({
      snapshotFonts: [inter],
      user: user([activated]),
      usedText: ['var:preset|font-family|inter'],
      themeJson: null,
    })
    expect(plan.copies.every((c) => 'site' in c.from)).toBe(true)
  })

  it('lists installed but unused fonts', () => {
    const plan = planFonts({
      snapshotFonts: [inter, mono],
      user: null,
      usedText: ['var:preset|font-family|inter'],
      themeJson: null,
    })
    expect(plan.unused).toEqual(['mono'])
    expect(plan.copies.some((c) => c.relPath.includes('mono'))).toBe(false)
  })

  it('flags data: and .eot sources and leaves the family out', () => {
    const bad = (src: string) => ({
      ...lora,
      fontFace: [{ fontFamily: 'Lora', fontWeight: '400', fontStyle: 'normal', src }],
    })
    for (const src of ['data:font/woff2;base64,AAAA', 'https://fonts.example.com/lora.eot']) {
      const plan = planFonts({
        snapshotFonts: [],
        user: user([bad(src)]),
        usedText: ['var:preset|font-family|lora'],
        themeJson: null,
      })
      expect(plan.families).toEqual([])
      expect(plan.copies).toEqual([])
      expect(plan.flags).toHaveLength(1)
      expect(plan.flags[0].slug).toBe('lora')
      expect(plan.flags[0].detail).toContain(src)
    }
  })

  it('flags an unsafe file name', () => {
    const odd: Fonts[number] = {
      ...inter,
      faces: [{ fontWeight: '400', fontStyle: 'normal', src: 'x', file: 'in ter.woff2' }],
    }
    const plan = planFonts({
      snapshotFonts: [odd],
      user: null,
      usedText: ['var:preset|font-family|inter'],
      themeJson: null,
    })
    expect(plan.families).toEqual([])
    expect(plan.flags[0].slug).toBe('inter')
  })

  it('skips a slug the theme already carries with file: sources', () => {
    const themeJson = {
      settings: {
        typography: {
          fontFamilies: [
            {
              slug: 'lora',
              name: 'Lora',
              fontFamily: 'Lora',
              fontFace: [{ src: ['file:./assets/fonts/lora.woff2'] }],
            },
          ],
        },
      },
    }
    const plan = planFonts({
      snapshotFonts: [],
      user: user([lora]),
      usedText: ['var:preset|font-family|lora'],
      themeJson,
    })
    expect(plan.families).toEqual([])
    expect(plan.copies).toEqual([])
    expect(plan.unused).toEqual([])
  })
})

describe('planFonts validation', () => {
  const withSrc = (src: string) => ({
    ...lora,
    fontFace: [{ fontFamily: 'Lora', fontWeight: '400', fontStyle: 'normal', src }],
  })
  it.each([
    'file:./../../x.woff2',
    'file:./a b.woff2',
    'file:./other/dir/x.woff2',
    'file:./assets/fonts/..',
    'file:./assets/fonts/sub/x.woff2',
  ])('flags the bad local src %s', (src) => {
    const plan = planFonts({
      snapshotFonts: [],
      user: user([withSrc(src)]),
      usedText: ['var:preset|font-family|lora'],
      themeJson: null,
    })
    expect(plan.families).toEqual([])
    expect(plan.flags).toHaveLength(1)
    expect(plan.flags[0].detail).toContain(src)
  })

  it('flags a later family whose file name collides with another source', () => {
    const a = withSrc('https://fonts.example.com/a.woff2')
    const b: Fonts[number] = {
      slug: 'lora',
      name: 'Lora',
      fontFamily: 'Lora',
      faces: [{ fontWeight: '400', fontStyle: 'normal', src: 'x', file: 'zeta-400-normal.woff2' }],
    }
    const plan = planFonts({
      snapshotFonts: [b],
      user: user([
        {
          ...a,
          slug: 'zeta',
          name: 'Zeta',
          fontFace: [{ ...a.fontFace[0], src: 'https://fonts.example.com/z.woff2' }],
        },
      ]),
      usedText: ['var:preset|font-family|lora var:preset|font-family|zeta'],
      themeJson: null,
    })
    expect(plan.families.map((f) => f.slug)).toEqual(['lora'])
    expect(plan.flags.map((f) => f.slug)).toEqual(['zeta'])
    expect(plan.copies).toHaveLength(1)
  })

  it('drops record entries with an unsafe local src', () => {
    const bad = withSrc('file:./../x.woff2')
    const u = user([bad])
    const plan = planFonts({ snapshotFonts: [], user: u, usedText: [], themeJson: null })
    const out = dropUnbakedFamilies(u, plan)
    expect((out.settings as any).typography.fontFamilies.custom).toEqual([])
  })
})

describe('dropUnbakedFamilies', () => {
  it('removes unused custom families and rewrites baked ones', () => {
    const u = user([lora, { ...lora, slug: 'spare', name: 'Spare' }])
    const plan = planFonts({
      snapshotFonts: [],
      user: u,
      usedText: ['var:preset|font-family|lora'],
      themeJson: null,
    })
    expect(plan.unused).toEqual(['spare'])
    const out = dropUnbakedFamilies(u, plan)
    const custom = (out.settings as any).typography.fontFamilies.custom
    expect(custom.map((f: any) => f.slug)).toEqual(['lora'])
    expect(custom[0].fontFace[0].src).toEqual(['file:./assets/fonts/lora-400-normal.woff2'])
    // input untouched
    expect((u.settings as any).typography.fontFamilies.custom).toHaveLength(2)
  })

  it('handles a flat array and leaves records without fontFamilies alone', () => {
    const flat: UserStyles = { settings: { typography: { fontFamilies: [lora] } } }
    const plan = planFonts({ snapshotFonts: [], user: flat, usedText: [], themeJson: null })
    expect((dropUnbakedFamilies(flat, plan).settings as any).typography.fontFamilies).toEqual([])
    const bare: UserStyles = { styles: { color: {} } }
    expect(dropUnbakedFamilies(bare, plan)).toEqual(bare)
  })
})

describe('theme-owned font sources', () => {
  const sub = 'file:./assets/fonts/inter/Inter.woff2'
  const themeJson = {
    settings: {
      typography: {
        fontFamilies: {
          theme: [
            {
              slug: 'inter',
              name: 'Inter',
              fontFamily: 'Inter',
              fontFace: [
                { fontFamily: 'Inter', fontWeight: '400', fontStyle: 'normal', src: [sub] },
              ],
            },
          ],
        },
      },
    },
  }
  const entry = (src: string, slug = 'inter') => ({
    slug,
    name: slug,
    fontFamily: slug,
    fontFace: [{ fontFamily: slug, fontWeight: '400', fontStyle: 'normal', src: [src] }],
  })

  it('counts a subfolder theme font as carried', () => {
    const plan = planFonts({
      snapshotFonts: [],
      user: null,
      usedText: ['var:preset|font-family|inter'],
      themeJson,
    })
    expect(plan.families).toEqual([])
    expect(plan.flags).toEqual([])
    expect(plan.themeSources).toEqual([sub])
  })

  it('keeps a record theme-origin entry that uses the theme src', () => {
    const u: UserStyles = {
      settings: { typography: { fontFamilies: { theme: [entry(sub)] } } },
    }
    const plan = planFonts({ snapshotFonts: [], user: u, usedText: [], themeJson })
    const out = dropUnbakedFamilies(u, plan)
    expect((out.settings as any).typography.fontFamilies.theme).toHaveLength(1)
  })

  it('still flags and drops an unknown subfolder src from the record', () => {
    const bad = entry('file:./assets/fonts/other/X.woff2', 'x')
    const u = user([bad])
    const plan = planFonts({
      snapshotFonts: [],
      user: u,
      usedText: ['var:preset|font-family|x'],
      themeJson,
    })
    expect(plan.flags.map((f) => f.slug)).toEqual(['x'])
    const out = dropUnbakedFamilies(u, plan)
    expect((out.settings as any).typography.fontFamilies.custom).toEqual([])
  })
})

describe('theme-origin record families', () => {
  const VARI = 'file:./assets/fonts/vari/Vari.woff2'
  const family = (slug: string, src: string) => ({
    slug,
    name: slug,
    fontFamily: slug,
    fontFace: [{ fontFamily: slug, fontWeight: '400', fontStyle: 'normal', src: [src] }],
  })
  const variation = (...entries: unknown[]): UserStyles => ({
    settings: { typography: { fontFamilies: { theme: entries } } },
  })
  const listOf = (u: UserStyles) => (u.settings as any).typography.fontFamilies.theme

  it('keeps a variation font whose subfolder file exists in the theme', () => {
    const u = variation(family('vari', VARI))
    const plan = planFonts({
      snapshotFonts: [],
      user: u,
      usedText: ['var:preset|font-family|vari'],
      themeJson: { settings: {} },
      themeFiles: [VARI],
    })
    expect(plan.flags).toEqual([])
    expect(plan.copies).toEqual([])
    expect(listOf(dropUnbakedFamilies(u, plan))).toEqual([family('vari', VARI)])
  })

  it('flags, never silently drops, a variation font whose file is not in the theme', () => {
    const u = variation(family('vari', VARI))
    const plan = planFonts({
      snapshotFonts: [],
      user: u,
      usedText: ['var:preset|font-family|vari'],
      themeJson: { settings: {} },
    })
    expect(plan.flags.map((f) => f.slug)).toEqual(['vari'])
    expect(plan.flags[0].detail).toContain(VARI)
    expect(listOf(dropUnbakedFamilies(u, plan))).toEqual([])
  })

  it("downloads a theme font's remote source like a custom one", () => {
    const u = variation(family('serif', 'https://fonts.example.com/serif.woff2'))
    const plan = planFonts({
      snapshotFonts: [],
      user: u,
      usedText: [],
      themeJson: { settings: {} },
    })
    expect(plan.copies).toEqual([
      {
        relPath: 'assets/fonts/serif-400-normal.woff2',
        from: { url: 'https://fonts.example.com/serif.woff2' },
      },
    ])
    expect(plan.unused).toEqual([])
    expect(listOf(dropUnbakedFamilies(u, plan))[0].fontFace[0].src).toEqual([
      'file:./assets/fonts/serif-400-normal.woff2',
    ])
  })

  it("keeps theme.json's own entry when the record's theme list gives the slug a remote source", () => {
    const own = family('inter', 'file:./assets/fonts/inter.woff2')
    const u = variation(family('inter', 'https://fonts.example.com/inter.woff2'))
    const plan = planFonts({
      snapshotFonts: [],
      user: u,
      usedText: ['var:preset|font-family|inter'],
      themeJson: { settings: { typography: { fontFamilies: [own] } } },
    })
    expect(plan.copies).toEqual([])
    expect(plan.flags).toEqual([])
    expect(listOf(dropUnbakedFamilies(u, plan))).toEqual([own])
  })

  it('never drops a used record entry without a flag', () => {
    const cases: UserStyles[] = [
      variation(family('a', 'file:./assets/fonts/missing/A.woff2')),
      variation(family('a', 'http://fonts.example.com/a.woff2')),
      user([family('a', 'data:font/woff2;base64,AAAA')]),
      { settings: { typography: { fontFamilies: [family('a', 'https://x.example.com/a.eot')] } } },
    ]
    for (const u of cases) {
      const plan = planFonts({
        snapshotFonts: [],
        user: u,
        usedText: ['var:preset|font-family|a'],
        themeJson: { settings: {} },
      })
      const kept = JSON.stringify(dropUnbakedFamilies(u, plan)).includes('"slug":"a"')
      expect(kept || plan.flags.some((f) => f.slug === 'a'), JSON.stringify(u)).toBe(true)
    }
  })
})

describe('the site record when the styles are not baked', () => {
  it('fills a used slug theme.json does not define, and lists none of its families as unused', () => {
    const record = user([lora, { ...lora, slug: 'spare', name: 'Spare' }])
    const plan = planFonts({
      snapshotFonts: [],
      user: null,
      record,
      usedText: ['{"styles":{"typography":{"fontFamily":"var:preset|font-family|lora"}}}'],
      themeJson: { settings: {} },
    })
    expect(plan.copies.map((c) => c.relPath)).toEqual(['assets/fonts/lora-400-normal.woff2'])
    expect(plan.families.map((f) => f.slug)).toEqual(['lora'])
    expect(plan.unused).toEqual([])
  })

  it('says in a flag that the theme still references the undefined preset', () => {
    const bad = {
      ...lora,
      fontFace: [{ ...lora.fontFace[0], src: 'http://fonts.example.com/lora.woff2' }],
    }
    const plan = planFonts({
      snapshotFonts: [],
      user: null,
      record: user([bad]),
      usedText: ['var:preset|font-family|lora'],
      themeJson: { settings: {} },
    })
    expect(plan.flags).toHaveLength(1)
    expect(plan.flags[0].detail).toContain('still reference var:preset|font-family|lora')
  })

  it('treats a flat record list as the custom origin', () => {
    const plan = planFonts({
      snapshotFonts: [],
      user: { settings: { typography: { fontFamilies: [lora] } } },
      usedText: [],
      themeJson: null,
    })
    expect(plan.unused).toEqual(['lora'])
  })
})
