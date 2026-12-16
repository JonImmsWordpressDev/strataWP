import { describe, expect, it } from 'vitest'
import { writeBackPresets } from '../write-back'
import { removeValueAtPath } from '../../utils/theme-json-edit'

const theme = (settings: Record<string, unknown>) => ({ version: 3, settings })
const palette = (...entries: Array<[string, string, string]>) => ({
  color: { palette: entries.map(([slug, color, name]) => ({ slug, color, name })) },
})

const COLOR = {
  path: 'tokens/color.json',
  text: `{
\t"color": {
\t\t"$type": "color",
\t\t"base": { "$value": "#ffffff", "$description": "Base" },
\t\t"accent": {
\t\t\t"$value": "#ff0000",
\t\t\t"$description": "Accent"
\t\t},
\t\t"muted": { "$value": "#eeeeee", "$description": "Muted" }
\t}
}
`,
}

describe('writeBackPresets', () => {
  it('changes a value in place and keeps the rest of the file byte for byte', () => {
    const before = theme(
      palette(
        ['base', '#ffffff', 'Base'],
        ['accent', '#ff0000', 'Accent'],
        ['muted', '#eeeeee', 'Muted']
      )
    )
    const after = theme(
      palette(
        ['base', '#ffffff', 'Base'],
        ['accent', '#00ff00', 'Accent'],
        ['muted', '#eeeeee', 'Muted']
      )
    )
    const out = writeBackPresets([COLOR], before, after)
    expect(out.changed).toEqual(['color.accent'])
    expect(out.files).toEqual([
      { path: 'tokens/color.json', text: COLOR.text.replace('"#ff0000"', '"#00ff00"') },
    ])
    expect(out.owned).toEqual(['settings.color.palette'])
  })

  it('adds a new preset to the file that holds the group, and renames through $description', () => {
    const before = theme(
      palette(
        ['base', '#ffffff', 'Base'],
        ['accent', '#ff0000', 'Accent'],
        ['muted', '#eeeeee', 'Muted']
      )
    )
    const after = theme(
      palette(
        ['base', '#ffffff', 'Background'],
        ['accent', '#ff0000', 'Accent'],
        ['muted', '#eeeeee', 'Muted'],
        ['brand', '#123456', 'Brand']
      )
    )
    const out = writeBackPresets([COLOR], before, after)
    expect(out.changed).toEqual(['color.base', 'color.brand'])
    const color = JSON.parse(out.files[0].text).color
    expect(color.base).toEqual({ $value: '#ffffff', $description: 'Background' })
    expect(color.brand).toEqual({ $value: '#123456', $description: 'Brand' })
    expect(Object.keys(color)).toEqual(['$type', 'base', 'accent', 'muted', 'brand'])
    expect(out.files[0].text).toContain('\t\t"brand": {\n\t\t\t"$value": "#123456",')
  })

  it('removes a preset that the site removed', () => {
    const before = theme(
      palette(
        ['base', '#ffffff', 'Base'],
        ['accent', '#ff0000', 'Accent'],
        ['muted', '#eeeeee', 'Muted']
      )
    )
    const after = theme(palette(['base', '#ffffff', 'Base'], ['muted', '#eeeeee', 'Muted']))
    const out = writeBackPresets([COLOR], before, after)
    expect(out.changed).toEqual(['color.accent'])
    expect(out.files[0].text).toBe(`{
\t"color": {
\t\t"$type": "color",
\t\t"base": { "$value": "#ffffff", "$description": "Base" },
\t\t"muted": { "$value": "#eeeeee", "$description": "Muted" }
\t}
}
`)
  })

  it('reports an aliased value, and a removed token another token refers to, as conflicts', () => {
    const files = [
      {
        path: 'tokens/color.json',
        text: JSON.stringify({
          base: { white: { $type: 'color', $value: '#ffffff' } },
          color: {
            $type: 'color',
            base: { $value: '{base.white}', $description: 'Base' },
            accent: { $value: '#ff0000', $description: 'Accent' },
            link: { $value: '{color.accent}', $description: 'Link' },
          },
        }),
      },
    ]
    const before = theme(
      palette(
        ['base', '#ffffff', 'Base'],
        ['accent', '#ff0000', 'Accent'],
        ['link', '#ff0000', 'Link']
      )
    )
    const after = theme(palette(['base', '#fafafa', 'Base'], ['link', '#ff0000', 'Link']))
    const out = writeBackPresets(files, before, after)
    expect(out.files).toEqual([])
    expect(out.changed).toEqual([])
    expect(out.conflicts.map((c) => c.path)).toEqual(['color.base', 'color.accent'])
    expect(out.conflicts[0].reason).toContain('{base.white}')
  })

  it('writes sizes to org.wordpress.size when the token uses it or the value is not a plain dimension', () => {
    const files = [
      {
        path: 'tokens/spacing.json',
        text: JSON.stringify(
          {
            spacing: {
              $type: 'dimension',
              small: {
                $value: '10px',
                $extensions: { 'org.wordpress': { size: 'clamp(8px, 1vw, 10px)' } },
              },
              medium: { $value: { value: 20, unit: 'px' } },
              large: { $value: '40px' },
            },
          },
          null,
          2
        ),
      },
    ]
    const sizes = (small: string, medium: string, large: string) =>
      theme({
        spacing: {
          spacingSizes: [
            { slug: 'small', name: 'small', size: small },
            { slug: 'medium', name: 'medium', size: medium },
            { slug: 'large', name: 'large', size: large },
          ],
        },
      })
    const out = writeBackPresets(
      files,
      sizes('clamp(8px, 1vw, 10px)', '20px', '40px'),
      sizes('clamp(8px, 2vw, 12px)', '24px', 'min(5vw, 48px)')
    )
    const spacing = JSON.parse(out.files[0].text).spacing
    expect(spacing.small.$extensions['org.wordpress'].size).toBe('clamp(8px, 2vw, 12px)')
    expect(spacing.medium.$value).toEqual({ value: 24, unit: 'px' })
    expect(spacing.large).toEqual({
      $value: '40px',
      $extensions: { 'org.wordpress': { size: 'min(5vw, 48px)' } },
    })
  })

  it('sets and removes fluid on a font size', () => {
    const files = [
      {
        path: 'tokens/typography.json',
        text: JSON.stringify({
          fontSize: {
            $type: 'dimension',
            body: {
              $value: '1rem',
              $description: 'Body',
              $extensions: { 'org.wordpress': { fluid: false } },
            },
            lead: { $value: '1.25rem', $description: 'Lead' },
          },
        }),
      },
    ]
    const sizes = (body: object, lead: object) =>
      theme({
        typography: {
          fontSizes: [
            { slug: 'body', name: 'Body', size: '1rem', ...body },
            { slug: 'lead', name: 'Lead', size: '1.25rem', ...lead },
          ],
        },
      })
    const out = writeBackPresets(
      files,
      sizes({ fluid: false }, {}),
      sizes({}, { fluid: { min: '1rem', max: '1.5rem' } })
    )
    const fontSize = JSON.parse(out.files[0].text).fontSize
    expect(fontSize.body).toEqual({
      $value: '1rem',
      $description: 'Body',
    })
    expect(fontSize.lead.$extensions['org.wordpress'].fluid).toEqual({ min: '1rem', max: '1.5rem' })
  })

  it('leaves lists the tokens do not own alone', () => {
    const before = theme({ ...palette(['base', '#ffffff', 'Base']), spacing: { spacingSizes: [] } })
    const after = theme({
      ...palette(['base', '#ffffff', 'Base']),
      spacing: { spacingSizes: [{ slug: 'x', name: 'X', size: '1px' }] },
    })
    const out = writeBackPresets([COLOR], before, after)
    expect(out.files).toEqual([])
    expect(out.owned).toEqual(['settings.color.palette'])
  })
})

describe('removeValueAtPath', () => {
  it('removes a first, middle, last and only member, keeping the other bytes', () => {
    const text = '{\n  "a": 1,\n  "b": { "x": 1 },\n  "c": 3\n}\n'
    expect(removeValueAtPath(text, ['a'])).toBe('{\n  "b": { "x": 1 },\n  "c": 3\n}\n')
    expect(removeValueAtPath(text, ['c'])).toBe('{\n  "a": 1,\n  "b": { "x": 1 }\n}\n')
    expect(removeValueAtPath(text, ['b', 'x'])).toBe('{\n  "a": 1,\n  "b": {},\n  "c": 3\n}\n')
    expect(removeValueAtPath(text, ['b', 'missing'])).toBe(text)
    expect(removeValueAtPath(text, ['zzz', 'y'])).toBe(text)
  })
})
