import { describe, expect, it } from 'vitest'
import { BakeError } from '../errors'
import { addFontFamilies, mergeGlobalStyles } from '../merge-styles'
import { stylesInStep } from '../styles'
import type { UserStyles } from '../styles'

const base = {
  version: 3,
  settings: {
    color: {
      palette: [
        { slug: 'base', name: 'Base', color: '#fff' },
        { slug: 'primary', name: 'Primary', color: '#000' },
        { slug: 'accent', name: 'Accent', color: '#f00' },
      ],
    },
    layout: { contentSize: '40rem' },
  },
  styles: { color: { text: '#222' }, elements: { link: { color: { text: '#00f' } } } },
}

function fileText(eol: string, indent: string): string {
  const json = JSON.stringify(
    {
      version: 3,
      $schema: 'https://schemas.wp.org/trunk/theme.json',
      settings: base.settings,
      templateParts: [{ name: 'header', title: 'Header', area: 'header' }],
    },
    null,
    indent
  )
  return json.split('\n').join(eol) + eol
}

const themeText = JSON.stringify(base, null, 2) + '\n'
const parse = (text: string) => JSON.parse(text)

describe('mergeGlobalStyles', () => {
  it('replaces the theme origin list whole, in the record order', () => {
    const user: UserStyles = {
      settings: {
        color: {
          palette: {
            theme: [
              { slug: 'base', name: 'Base', color: '#fff' },
              { slug: 'primary', name: 'Primary', color: '#123' },
              { slug: 'accent', name: 'Accent', color: '#f00' },
            ],
          },
        },
      },
    }
    const out = parse(mergeGlobalStyles(themeText, user).themeJson)
    expect(out.settings.color.palette.map((p: { slug: string }) => p.slug)).toEqual([
      'base',
      'primary',
      'accent',
    ])
    expect(out.settings.color.palette[1].color).toBe('#123')
  })

  it('drops a theme.json slug the record list omits', () => {
    const user: UserStyles = {
      settings: { color: { palette: { theme: [{ slug: 'base', name: 'Base', color: '#fff' }] } } },
    }
    const out = parse(mergeGlobalStyles(themeText, user).themeJson)
    expect(out.settings.color.palette).toEqual([{ slug: 'base', name: 'Base', color: '#fff' }])
  })

  it('writes the theme list into the theme key when theme.json uses origins', () => {
    const text = JSON.stringify(
      {
        version: 3,
        settings: { color: { palette: { theme: [{ slug: 'a', color: '#1' }], custom: [] } } },
      },
      null,
      2
    )
    const user: UserStyles = {
      settings: { color: { palette: { theme: [{ slug: 'a', color: '#2' }] } } },
    }
    const out = parse(mergeGlobalStyles(text, user).themeJson)
    expect(out.settings.color.palette.theme).toEqual([{ slug: 'a', color: '#2' }])
    expect(out.settings.color.palette.custom).toEqual([])
  })

  it('appends a custom origin entry and upserts an existing slug', () => {
    const user: UserStyles = {
      settings: {
        color: {
          palette: {
            custom: [
              { slug: 'custom-brand', name: 'Brand', color: '#abc' },
              { slug: 'accent', name: 'Accent', color: '#0f0' },
            ],
          },
        },
      },
    }
    const out = parse(mergeGlobalStyles(themeText, user).themeJson)
    const palette = out.settings.color.palette
    expect(palette.map((p: { slug: string }) => p.slug)).toEqual([
      'base',
      'primary',
      'accent',
      'custom-brand',
    ])
    expect(palette[2].color).toBe('#0f0')
  })

  it('reports a default origin and does not merge it', () => {
    const user: UserStyles = {
      settings: { color: { palette: { default: [{ slug: 'x', color: '#000' }] } } },
    }
    const result = mergeGlobalStyles(themeText, user)
    expect(result.reported).toEqual([
      {
        path: 'settings.color.palette.default',
        reason: 'theme.json cannot change WordPress default presets',
      },
    ])
    expect(result.themeJson).toBe(themeText)
  })

  it('handles preset paths under blocks', () => {
    const user: UserStyles = {
      settings: {
        blocks: { 'core/button': { color: { palette: { custom: [{ slug: 'b', color: '#1' }] } } } },
      },
    }
    const out = parse(mergeGlobalStyles(themeText, user).themeJson)
    expect(out.settings.blocks['core/button'].color.palette).toEqual([{ slug: 'b', color: '#1' }])
  })

  it('merges styles with the admin values winning', () => {
    const user: UserStyles = {
      styles: {
        color: { text: '#333', background: '#eee' },
        elements: { link: { typography: { textDecoration: 'none' } } },
      },
    }
    const out = parse(mergeGlobalStyles(themeText, user).themeJson)
    expect(out.styles.color).toEqual({ text: '#333', background: '#eee' })
    expect(out.styles.elements.link).toEqual({
      color: { text: '#00f' },
      typography: { textDecoration: 'none' },
    })
  })

  it('keeps every line outside settings and styles byte-identical (tabs, CRLF)', () => {
    const text = fileText('\r\n', '\t')
    const user: UserStyles = {
      settings: { layout: { contentSize: '50rem' } },
      styles: { color: { text: '#333' } },
    }
    const result = mergeGlobalStyles(text, user).themeJson
    expect(result.includes('\n') && !/[^\r]\n/.test(result)).toBe(true)
    const parts = (t: string) =>
      t.slice(t.indexOf('"templateParts"'), t.indexOf(']', t.indexOf('"templateParts"')) + 1)
    expect(parts(result)).toBe(parts(text))
    expect(Object.keys(parse(result))).toEqual([
      'version',
      '$schema',
      'settings',
      'templateParts',
      'styles',
    ])
  })

  it('refuses a theme.json that is not version 3', () => {
    const text = JSON.stringify({ version: 2, settings: {} })
    expect(() => mergeGlobalStyles(text, { styles: { color: { text: '#1' } } })).toThrow(BakeError)
    expect(() => mergeGlobalStyles(text, { styles: { color: { text: '#1' } } })).toThrow(
      'styles bake needs theme.json version 3'
    )
  })

  it('round-trips: the merged theme.json is in step with the record', () => {
    const user: UserStyles = {
      settings: {
        color: {
          palette: {
            theme: [
              { slug: 'base', name: 'Base', color: '#fff' },
              { slug: 'primary', name: 'Primary', color: '#123' },
            ],
          },
        },
        layout: { contentSize: '60rem' },
      },
      styles: { color: { text: '#444' }, elements: { link: { color: { text: '#0a0' } } } },
    }
    const result = mergeGlobalStyles(themeText, user)
    expect(stylesInStep(user, parse(result.themeJson))).toBe(true)
  })

  it('treats a flat record preset list as the custom origin: upserted by slug, not replaced', () => {
    const user: UserStyles = {
      settings: {
        color: {
          palette: [
            { slug: 'accent', name: 'Accent', color: '#0f0' },
            { slug: 'extra', name: 'Extra', color: '#abc' },
          ],
        },
      },
    }
    const result = mergeGlobalStyles(themeText, user)
    const palette = parse(result.themeJson).settings.color.palette
    expect(palette.map((p: { slug: string }) => p.slug)).toEqual([
      'base',
      'primary',
      'accent',
      'extra',
    ])
    expect(palette[2].color).toBe('#0f0')
    expect(stylesInStep(user, parse(themeText))).toBe(false)
    expect(stylesInStep(user, parse(result.themeJson))).toBe(true)
  })

  it('round-trips theme and custom origins together', () => {
    const user: UserStyles = {
      settings: {
        color: {
          palette: {
            theme: [
              { slug: 'base', name: 'Base', color: '#fff' },
              { slug: 'primary', name: 'Primary', color: '#123' },
            ],
            custom: [{ slug: 'brand', name: 'Brand', color: '#abc' }],
          },
        },
      },
    }
    const result = mergeGlobalStyles(themeText, user)
    expect(
      parse(result.themeJson).settings.color.palette.map((p: { slug: string }) => p.slug)
    ).toEqual(['base', 'primary', 'brand'])
    expect(stylesInStep(user, parse(result.themeJson))).toBe(true)
  })
})

describe('addFontFamilies', () => {
  const family = (slug: string, name = slug) => ({
    slug,
    name,
    fontFamily: name,
    fontFace: [
      {
        fontFamily: name,
        fontWeight: '400',
        fontStyle: 'normal',
        src: [`file:./assets/fonts/${slug}.woff2`],
      },
    ],
  })

  it('appends a new family and upserts an existing slug', () => {
    const text = JSON.stringify(
      { version: 3, settings: { typography: { fontFamilies: [family('a', 'Old'), family('b')] } } },
      null,
      2
    )
    const out = parse(addFontFamilies(text, [family('a', 'New'), family('c')]))
    const list = out.settings.typography.fontFamilies
    expect(list.map((f: { slug: string }) => f.slug)).toEqual(['a', 'b', 'c'])
    expect(list[0].name).toBe('New')
  })

  it('creates the list, or uses the theme key when origins are used', () => {
    const none = parse(addFontFamilies(JSON.stringify({ version: 3 }), [family('a')]))
    expect(none.settings.typography.fontFamilies).toHaveLength(1)

    const origins = JSON.stringify({
      version: 3,
      settings: { typography: { fontFamilies: { theme: [family('b')] } } },
    })
    const out = parse(addFontFamilies(origins, [family('a')]))
    expect(out.settings.typography.fontFamilies.theme.map((f: { slug: string }) => f.slug)).toEqual(
      ['b', 'a']
    )
  })

  it('leaves everything outside settings byte-identical and requires version 3', () => {
    const text = fileText('\r\n', '\t')
    const result = addFontFamilies(text, [family('a')])
    expect(result.startsWith(text.slice(0, text.indexOf('"settings"')))).toBe(true)
    expect(result).toContain(text.slice(text.indexOf('"templateParts"')))
    expect(() => addFontFamilies(JSON.stringify({ version: 2 }), [family('a')])).toThrow(
      'styles bake needs theme.json version 3'
    )
  })
})
