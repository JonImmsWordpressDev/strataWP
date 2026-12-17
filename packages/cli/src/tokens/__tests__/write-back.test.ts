import { describe, expect, it } from 'vitest'
import { parseBoxShadow, writeBackPresets } from '../write-back'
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

describe('writeBackPresets: gradients', () => {
  const GRADIENT = {
    path: 'tokens/gradient.json',
    text: `{
  "gradient": {
    "$type": "gradient",
    "fade": {
      "$value": [
        { "color": "{color.accent}", "position": 0 },
        { "color": "#ffffff", "position": 1 }
      ],
      "$description": "Fade"
    }
  }
}
`,
  }
  const COLORS = palette(
    ['base', '#ffffff', 'Base'],
    ['accent', '#ff0000', 'Accent'],
    ['muted', '#eeeeee', 'Muted']
  )
  const withGradients = (...entries: Array<[string, string, string]>) =>
    theme({
      color: {
        ...COLORS.color,
        gradients: entries.map(([slug, gradient, name]) => ({ slug, gradient, name })),
      },
    })
  const FADE = 'linear-gradient(180deg, var(--wp--preset--color--accent) 0%, #ffffff 100%)'

  it('turns preset variables back into color aliases and keeps unchanged stops', () => {
    const out = writeBackPresets(
      [COLOR, GRADIENT],
      withGradients(['fade', FADE, 'Fade']),
      withGradients([
        'fade',
        'linear-gradient(180deg, var(--wp--preset--color--accent) 0%, var(--wp--preset--color--muted) 80%)',
        'Fade',
      ])
    )
    expect(out.conflicts).toEqual([])
    expect(out.changed).toEqual(['gradient.fade'])
    expect(out.owned).toContain('settings.color.gradients')
    const token = JSON.parse(out.files[0].text).gradient.fade
    expect(token.$value).toEqual([
      { color: '{color.accent}', position: 0 },
      { color: '{color.muted}', position: 0.8 },
    ])
    expect(token.$extensions).toBeUndefined()
  })

  it('writes a changed angle to org.wordpress.angle and creates new gradient tokens', () => {
    const out = writeBackPresets(
      [COLOR, GRADIENT],
      withGradients(['fade', FADE, 'Fade']),
      withGradients(
        ['fade', FADE.replace('180deg', '45deg'), 'Fade'],
        ['dusk', 'linear-gradient(to right, #000000 0%, rgb(0, 0, 255) 100%)', 'Dusk']
      )
    )
    expect(out.conflicts).toEqual([])
    expect(out.changed).toEqual(['gradient.fade', 'gradient.dusk'])
    const group = JSON.parse(out.files[0].text).gradient
    expect(group.fade.$extensions).toEqual({ 'org.wordpress': { angle: '45deg' } })
    expect(group.fade.$value[0]).toEqual({ color: '{color.accent}', position: 0 })
    expect(group.dusk).toEqual({
      $value: [
        { color: '#000000', position: 0 },
        { color: 'rgb(0, 0, 255)', position: 1 },
      ],
      $description: 'Dusk',
      $extensions: { 'org.wordpress': { angle: 'to right' } },
    })
  })

  it('reports a gradient a token cannot hold as a conflict', () => {
    const out = writeBackPresets(
      [COLOR, GRADIENT],
      withGradients(['fade', FADE, 'Fade']),
      withGradients(['fade', 'radial-gradient(#000, #fff)', 'Fade'])
    )
    expect(out.files).toEqual([])
    expect(out.conflicts).toHaveLength(1)
    expect(out.conflicts[0].path).toBe('gradient.fade')
    expect(out.conflicts[0].reason).toMatch(/only linear-gradient/)
  })
})

describe('parseBoxShadow', () => {
  it('reads the layers a shadow token generates', () => {
    expect(parseBoxShadow('0 0 50px rgb(10, 10, 10, 0.1)')).toEqual([
      { offsetX: '0', offsetY: '0', blur: '50px', color: 'rgb(10, 10, 10, 0.1)' },
    ])
    expect(
      parseBoxShadow('1px 2px 3px 4px #000, inset 0 0 0 1px var(--wp--preset--color--base)')
    ).toEqual([
      { offsetX: '1px', offsetY: '2px', blur: '3px', spread: '4px', color: '#000' },
      {
        offsetX: '0',
        offsetY: '0',
        blur: '0',
        spread: '1px',
        color: 'var(--wp--preset--color--base)',
        inset: true,
      },
    ])
  })

  it('rejects shapes a token would not write back the same', () => {
    expect(parseBoxShadow('none')).toBeNull()
    expect(parseBoxShadow('2px 2px #000')).toBeNull()
    expect(parseBoxShadow('#000 2px 2px 4px')).toBeNull()
    expect(parseBoxShadow('2px 2px 4px #000 inset')).toBeNull()
  })
})

describe('writeBackPresets: shadows', () => {
  const SHADOW = {
    path: 'tokens/shadow.json',
    text: `{
  "shadow": {
    "$type": "shadow",
    "soft": {
      "$value": {
        "color": "{color.accent}",
        "offsetX": "0",
        "offsetY": { "value": 4, "unit": "px" },
        "blur": "12px"
      },
      "$description": "Soft"
    }
  }
}
`,
  }
  const withShadows = (...entries: Array<[string, string, string]>) =>
    theme({
      ...palette(
        ['base', '#ffffff', 'Base'],
        ['accent', '#ff0000', 'Accent'],
        ['muted', '#eeeeee', 'Muted']
      ),
      shadow: { presets: entries.map(([slug, shadow, name]) => ({ slug, shadow, name })) },
    })
  const SOFT = '0 4px 12px var(--wp--preset--color--accent)'

  it('turns preset variables back into color aliases and keeps unchanged layers', () => {
    const out = writeBackPresets(
      [COLOR, SHADOW],
      withShadows(['soft', SOFT, 'Soft']),
      withShadows(['soft', `${SOFT}, inset 0 0 0 1px var(--wp--preset--color--muted)`, 'Soft'])
    )
    expect(out.conflicts).toEqual([])
    expect(out.changed).toEqual(['shadow.soft'])
    expect(out.owned).toContain('settings.shadow.presets')
    expect(JSON.parse(out.files[0].text).shadow.soft.$value).toEqual([
      { color: '{color.accent}', offsetX: '0', offsetY: { value: 4, unit: 'px' }, blur: '12px' },
      {
        offsetX: '0',
        offsetY: '0',
        blur: '0',
        spread: '1px',
        color: '{color.muted}',
        inset: true,
      },
    ])
  })

  it('writes a changed single layer as an object and creates new shadow tokens', () => {
    const out = writeBackPresets(
      [COLOR, SHADOW],
      withShadows(['soft', SOFT, 'Soft']),
      withShadows(
        ['soft', '0 6px 12px var(--wp--preset--color--accent)', 'Soft'],
        ['hard', '5px 5px 0 rgb(10, 10, 10, 1)', 'Hard']
      )
    )
    expect(out.conflicts).toEqual([])
    expect(out.changed).toEqual(['shadow.soft', 'shadow.hard'])
    const group = JSON.parse(out.files[0].text).shadow
    expect(group.soft.$value).toEqual({
      offsetX: '0',
      offsetY: '6px',
      blur: '12px',
      color: '{color.accent}',
    })
    expect(group.hard).toEqual({
      $value: { offsetX: '5px', offsetY: '5px', blur: '0', color: 'rgb(10, 10, 10, 1)' },
      $description: 'Hard',
    })
  })

  it('reports a shadow a token cannot hold as a conflict', () => {
    const out = writeBackPresets(
      [COLOR, SHADOW],
      withShadows(['soft', SOFT, 'Soft']),
      withShadows(['soft', '2px 2px #000', 'Soft'])
    )
    expect(out.files).toEqual([])
    expect(out.conflicts).toHaveLength(1)
    expect(out.conflicts[0].path).toBe('shadow.soft')
    expect(out.conflicts[0].reason).toMatch(/can be written to a shadow token/)
  })
})
