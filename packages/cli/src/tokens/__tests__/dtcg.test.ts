import { describe, expect, it } from 'vitest'
import { parseOrderedJson, toPlain } from '../ordered-json'
import { parseTokenFiles } from '../dtcg'

const file = (path: string, data: unknown) => ({ path, text: JSON.stringify(data) })
const codes = (files: Array<{ path: string; text: string }>) =>
  parseTokenFiles(files).diagnostics.map((d) => d.code)

describe('parseOrderedJson', () => {
  it('keeps integer-like keys in written order', () => {
    const value = parseOrderedJson('{"60": 1, "b": {"20": [true, null, "x"]}, "10": 2.5}')
    expect([...(value as Map<string, unknown>).keys()]).toEqual(['60', 'b', '10'])
    expect(toPlain(value)).toEqual({ '60': 1, b: { '20': [true, null, 'x'] }, '10': 2.5 })
  })

  it('reads empty objects, arrays and escaped strings', () => {
    expect(toPlain(parseOrderedJson('{ "a": {}, "b": [ ], "c": "q\\"uote" }'))).toEqual({
      a: {},
      b: [],
      c: 'q"uote',
    })
  })

  it('throws on invalid JSON', () => {
    expect(() => parseOrderedJson('{"a": }')).toThrow()
  })
})

describe('parseTokenFiles', () => {
  it('maps the color group to palette presets, key as slug and $description as name', () => {
    const { sections, diagnostics } = parseTokenFiles([
      file('tokens/color.json', {
        color: {
          $type: 'color',
          base: { $value: '#ffffff', $description: 'Base' },
          accent: { $value: '#ff0000' },
        },
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.palette).toEqual([
      { slug: 'base', name: 'Base', color: '#ffffff' },
      { slug: 'accent', name: 'accent', color: '#ff0000' },
    ])
    expect(sections.fontSizes).toBeUndefined()
    expect(sections.spacingSizes).toBeUndefined()
  })

  it('keeps numeric slugs in file order', () => {
    const { sections } = parseTokenFiles([
      {
        path: 'tokens/spacing.json',
        text: '{"spacing": {"$type": "dimension", "60": {"$value": "3rem"}, "10": {"$value": "1rem"}}}',
      },
    ])
    expect(sections.spacingSizes?.map((s) => s.slug)).toEqual(['60', '10'])
  })

  it('flattens nested groups into hyphenated slugs and inherits $type', () => {
    const { sections, diagnostics } = parseTokenFiles([
      file('tokens/color.json', {
        color: { $type: 'color', brand: { light: { $value: '#eeeeee' } } },
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.palette).toEqual([
      { slug: 'brand-light', name: 'brand-light', color: '#eeeeee' },
    ])
  })

  it('resolves aliases, including to groups that are not presets', () => {
    const { sections, diagnostics } = parseTokenFiles([
      file('tokens/base.json', { base: { blue: { $type: 'color', $value: '#0000ff' } } }),
      file('tokens/color.json', {
        color: {
          primary: { $type: 'color', $value: '{base.blue}' },
          link: { $value: '{color.primary}' },
        },
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.palette?.map((p) => p.color)).toEqual(['#0000ff', '#0000ff'])
  })

  it('accepts DTCG color and dimension objects', () => {
    const { sections, diagnostics } = parseTokenFiles([
      file('tokens/color.json', {
        color: {
          $type: 'color',
          hex: { $value: { colorSpace: 'srgb', components: [0, 0, 1], hex: '#0000ff' } },
          rgb: { $value: { colorSpace: 'srgb', components: [1, 0.5, 0] } },
          translucent: { $value: { colorSpace: 'srgb', components: [0, 0, 0], alpha: 0.5 } },
        },
      }),
      file('tokens/spacing.json', {
        spacing: { $type: 'dimension', s: { $value: { value: 1.5, unit: 'rem' } } },
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.palette?.map((p) => p.color)).toEqual(['#0000ff', '#ff8000', '#00000080'])
    expect(sections.spacingSizes).toEqual([{ slug: 's', name: 's', size: '1.5rem' }])
  })

  it('reads WordPress extensions: fluid sizes, raw sizes and font faces', () => {
    const fontFace = [
      { fontFamily: 'Inter', fontWeight: '400', src: ['file:./assets/fonts/inter.woff2'] },
    ]
    const wp = (data: unknown) => ({ 'org.wordpress': data })
    const { sections, diagnostics } = parseTokenFiles([
      file('tokens/typography.json', {
        fontSize: {
          $type: 'dimension',
          fixed: { $value: '16px', $extensions: wp({ fluid: false }) },
          fluid: { $value: '20px', $extensions: wp({ fluid: { min: '18px', max: '20px' } }) },
          plain: { $value: '24px' },
        },
        fontFamily: {
          $type: 'fontFamily',
          inter: {
            $value: ['Inter', 'Helvetica Neue', 'sans-serif'],
            $extensions: wp({ fontFace }),
          },
          mono: { $value: 'ui-monospace, monospace' },
        },
      }),
      file('tokens/spacing.json', {
        spacing: {
          $type: 'dimension',
          m: { $value: '40px', $extensions: wp({ size: 'clamp(30px, 4vw, 40px)' }) },
        },
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.fontSizes).toEqual([
      { slug: 'fixed', name: 'fixed', size: '16px', fluid: false },
      { slug: 'fluid', name: 'fluid', size: '20px', fluid: { min: '18px', max: '20px' } },
      { slug: 'plain', name: 'plain', size: '24px' },
    ])
    expect(sections.fontFamilies).toEqual([
      {
        slug: 'inter',
        name: 'inter',
        fontFamily: "Inter, 'Helvetica Neue', sans-serif",
        fontFace,
      },
      { slug: 'mono', name: 'mono', fontFamily: 'ui-monospace, monospace' },
    ])
    expect(sections.spacingSizes).toEqual([
      { slug: 'm', name: 'm', size: 'clamp(30px, 4vw, 40px)' },
    ])
  })

  it('reads contrast pairs from the color group, with optional levels', () => {
    const { sections, diagnostics } = parseTokenFiles([
      file('tokens/color.json', {
        color: {
          $type: 'color',
          $extensions: {
            'org.wordpress': {
              contrastPairs: [
                ['a', 'b'],
                ['b', 'a', 'large'],
              ],
            },
          },
          a: { $value: '#000' },
          b: { $value: '#fff' },
        },
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.contrastPairs).toEqual([
      { foreground: 'a', background: 'b', level: 'text' },
      { foreground: 'b', background: 'a', level: 'large' },
    ])
  })

  it('skips top-level $ keys such as Tokens Studio metadata', () => {
    expect(
      codes([
        file('tokens/color.json', {
          $themes: [],
          color: { a: { $type: 'color', $value: '#000' } },
        }),
      ])
    ).toEqual([])
  })

  it('reports errors with the file they come from', () => {
    const { diagnostics } = parseTokenFiles([{ path: 'tokens/bad.json', text: '{' }])
    expect(diagnostics).toEqual([
      expect.objectContaining({ level: 'error', code: 'invalid-json', file: 'tokens/bad.json' }),
    ])
  })

  it('rejects a token defined in two files', () => {
    expect(
      codes([
        file('tokens/a.json', { color: { $type: 'color', x: { $value: '#000' } } }),
        file('tokens/b.json', { color: { $type: 'color', x: { $value: '#111' } } }),
      ])
    ).toEqual(['duplicate-token'])
  })

  it('rejects slugs that collide after flattening', () => {
    expect(
      codes([
        file('tokens/color.json', {
          color: { $type: 'color', 'a-b': { $value: '#000' }, a: { b: { $value: '#111' } } },
        }),
      ])
    ).toEqual(['duplicate-slug'])
  })

  it('rejects wrong types, bad values, missing and circular aliases, and bad extensions', () => {
    const one = (data: unknown) => codes([file('t.json', data)])
    expect(one({ color: { x: { $type: 'dimension', $value: '1px' } } })).toEqual(['type-mismatch'])
    expect(one({ color: { $type: 'color', x: { $value: 12 } } })).toEqual(['invalid-value'])
    expect(one({ spacing: { $type: 'dimension', x: { $value: { value: '1' } } } })).toEqual([
      'invalid-value',
    ])
    expect(one({ color: { $type: 'color', x: { $value: '{color.nope}' } } })).toEqual([
      'unresolved-alias',
    ])
    expect(
      one({ color: { $type: 'color', x: { $value: '{color.y}' }, y: { $value: '{color.x}' } } })
    ).toEqual(['alias-cycle', 'alias-cycle'])
    expect(
      one({
        fontSize: {
          $type: 'dimension',
          x: { $value: '1px', $extensions: { 'org.wordpress': { fluid: 'yes' } } },
        },
      })
    ).toEqual(['invalid-extension'])
    expect(
      one({ color: { $extensions: { 'org.wordpress': { contrastPairs: [['a']] } } } })
    ).toEqual(['invalid-extension'])
    expect(one({ color: { $type: 'color', $value: '#000' } })).toEqual(['invalid-group'])
  })
})

describe('gradient tokens', () => {
  const COLORS = file('tokens/color.json', {
    base: { blue: { $value: '#0000ff', $type: 'color' } },
    color: {
      $type: 'color',
      primary: { $value: '#0000ff' },
      brand: { light: { $value: '{base.blue}' } },
    },
  })
  const gradient = (token: Record<string, unknown>) =>
    file('tokens/gradient.json', { gradient: { $type: 'gradient', fade: token } })

  it('writes a linear-gradient at org.wordpress.angle, color aliases as preset variables', () => {
    const { sections, diagnostics } = parseTokenFiles([
      COLORS,
      gradient({
        $value: [
          { color: '{color.primary}', position: 0 },
          { color: '{color.brand.light}', position: 0.5 },
          { color: '#ffffff', position: 1 },
        ],
        $description: 'Fade',
        $extensions: { 'org.wordpress': { angle: '90deg' } },
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.gradients).toEqual([
      {
        slug: 'fade',
        name: 'Fade',
        gradient:
          'linear-gradient(90deg, var(--wp--preset--color--primary) 0%, var(--wp--preset--color--brand-light) 50%, #ffffff 100%)',
      },
    ])
  })

  it('defaults the angle to 180deg and resolves aliases outside the color group to colors', () => {
    const { sections, diagnostics } = parseTokenFiles([
      COLORS,
      gradient({
        $value: [
          { color: '{base.blue}', position: 0 },
          { color: { colorSpace: 'srgb', components: [1, 1, 1] }, position: 0.333 },
        ],
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.gradients?.[0].gradient).toBe(
      'linear-gradient(180deg, #0000ff 0%, #ffffff 33.3%)'
    )
  })

  it('reports bad stops, positions and angles', () => {
    expect(codes([COLORS, gradient({ $value: [{ color: '#fff', position: 0 }] })])).toEqual([
      'invalid-value',
    ])
    expect(
      codes([
        COLORS,
        gradient({
          $value: [
            { color: '#fff', position: 0 },
            { color: '#000', position: 100 },
          ],
        }),
      ])
    ).toEqual(['invalid-value'])
    expect(
      codes([
        COLORS,
        gradient({
          $value: [
            { color: '{color.missing}', position: 0 },
            { color: '#000', position: 1 },
          ],
        }),
      ])
    ).toEqual(['unresolved-alias'])
    expect(
      codes([
        COLORS,
        gradient({
          $value: [
            { color: '#fff', position: 0 },
            { color: '#000', position: 1 },
          ],
          $extensions: { 'org.wordpress': { angle: 90 } },
        }),
      ])
    ).toEqual(['invalid-extension'])
    expect(codes([COLORS, gradient({ $type: 'color', $value: '#fff' })])).toEqual(['type-mismatch'])
  })
})

describe('shadow tokens', () => {
  const COLORS = file('tokens/color.json', {
    color: { $type: 'color', contrast: { $value: '#111111' } },
  })
  const shadow = (token: Record<string, unknown>) =>
    file('tokens/shadow.json', { shadow: { $type: 'shadow', soft: token } })

  it('writes a box-shadow, color aliases as preset variables and spread only when given', () => {
    const { sections, diagnostics } = parseTokenFiles([
      COLORS,
      shadow({
        $value: {
          color: '{color.contrast}',
          offsetX: '0px',
          offsetY: { value: 4, unit: 'px' },
          blur: '12px',
          spread: '-2px',
        },
        $description: 'Soft',
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.shadows).toEqual([
      {
        slug: 'soft',
        name: 'Soft',
        shadow: '0px 4px 12px -2px var(--wp--preset--color--contrast)',
      },
    ])
  })

  it('joins layers with commas and writes inset first', () => {
    const { sections, diagnostics } = parseTokenFiles([
      COLORS,
      shadow({
        $value: [
          { color: 'rgb(0, 0, 0, 0.2)', offsetX: '0', offsetY: '1px', blur: '2px' },
          { color: '#ffffff', offsetX: 0, offsetY: '0', blur: '0', spread: '1px', inset: true },
        ],
      }),
    ])
    expect(diagnostics).toEqual([])
    expect(sections.shadows?.[0].shadow).toBe(
      '0 1px 2px rgb(0, 0, 0, 0.2), inset 0 0 0 1px #ffffff'
    )
  })

  it('reports missing parts, bad dimensions, bad inset and a wrong type', () => {
    expect(
      codes([COLORS, shadow({ $value: { color: '#000', offsetX: '0', offsetY: '0' } })])
    ).toEqual(['invalid-value'])
    expect(
      codes([COLORS, shadow({ $value: { color: '#000', offsetX: '0', offsetY: '0', blur: 4 } })])
    ).toEqual(['invalid-value'])
    expect(
      codes([
        COLORS,
        shadow({
          $value: { color: '#000', offsetX: '0', offsetY: '0', blur: '4px', inset: 'yes' },
        }),
      ])
    ).toEqual(['invalid-value'])
    expect(codes([COLORS, shadow({ $value: [] })])).toEqual(['invalid-value'])
    expect(
      codes([
        COLORS,
        shadow({ $value: { color: '{color.missing}', offsetX: '0', offsetY: '0', blur: '4px' } }),
      ])
    ).toEqual(['unresolved-alias'])
    expect(codes([COLORS, shadow({ $type: 'color', $value: '#fff' })])).toEqual(['type-mismatch'])
  })
})
