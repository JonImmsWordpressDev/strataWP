import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  checkContrast,
  checkCoreSlugs,
  checkDerivedContrast,
  compositeOver,
  contrastFailures,
  contrastMode,
  contrastRatio,
  deriveContrastPairs,
  parseColor,
  resolveStyleColor,
} from '../checks'
import { generateFromTokens, presetsToCss } from '../generate'
import { readTokenFiles, runTokens } from '../files'

const here = path.dirname(fileURLToPath(import.meta.url))
const basicTheme = path.resolve(here, '../../../../../examples/basic-theme')

const file = (p: string, data: unknown) => ({ path: p, text: JSON.stringify(data) })
const colors = (palette: Record<string, string>, pairs?: unknown[]) =>
  file('tokens/color.json', {
    color: {
      $type: 'color',
      ...(pairs ? { $extensions: { 'org.wordpress': { contrastPairs: pairs } } } : {}),
      ...Object.fromEntries(Object.entries(palette).map(([slug, $value]) => [slug, { $value }])),
    },
  })

const THEME = `{
\t"$schema": "https://schemas.wp.org/trunk/theme.json",
\t"version": 3,
\t"settings": {
\t\t"color": {
\t\t\t"defaultPalette": false,
\t\t\t"palette": [ { "slug": "old", "color": "#123456", "name": "Old" } ],
\t\t\t"gradients": [ {"slug": "g", "gradient": "linear-gradient(red, blue)", "name": "G"} ]
\t\t},
\t\t"layout": { "contentSize": "640px" }
\t},
\t"styles": { "color": { "background": "var(--wp--preset--color--base)" } }
}
`

describe('generateFromTokens', () => {
  it('rewrites only the owned list and keeps every other byte', () => {
    const result = generateFromTokens(THEME, [colors({ base: '#ffffff' })])
    expect(result.changed).toEqual(['settings.color.palette'])
    const [beforePalette, afterPalette] = [THEME, result.themeJson].map((t) =>
      t.indexOf('"palette"')
    )
    expect(result.themeJson.slice(0, afterPalette)).toBe(THEME.slice(0, beforePalette))
    const tail = THEME.slice(THEME.indexOf(',\n\t\t\t"gradients"'))
    expect(result.themeJson.endsWith(tail)).toBe(true)
    expect(result.themeJson).toContain(
      '"palette": [\n\t\t\t\t{\n\t\t\t\t\t"slug": "base",\n\t\t\t\t\t"color": "#ffffff",\n\t\t\t\t\t"name": "base"\n\t\t\t\t}\n\t\t\t]'
    )
    const parsed = JSON.parse(result.themeJson)
    expect(parsed.settings.color.gradients).toEqual(JSON.parse(THEME).settings.color.gradients)
    expect(parsed.styles).toEqual(JSON.parse(THEME).styles)
  })

  it('leaves sections without a token group alone, and creates missing paths', () => {
    const result = generateFromTokens(THEME, [
      file('tokens/spacing.json', { spacing: { $type: 'dimension', s: { $value: '1rem' } } }),
    ])
    expect(result.changed).toEqual(['settings.spacing.spacingSizes'])
    const parsed = JSON.parse(result.themeJson)
    expect(parsed.settings.color.palette).toEqual(JSON.parse(THEME).settings.color.palette)
    expect(parsed.settings.spacing).toEqual({
      spacingSizes: [{ name: 's', slug: 's', size: '1rem' }],
    })
    expect(result.themeJson).toContain(
      '\t\t"layout": { "contentSize": "640px" },\n\t\t"spacing": {\n\t\t\t"spacingSizes": ['
    )
  })

  it('returns the same text when the presets already match, whatever their key order', () => {
    const first = generateFromTokens(THEME, [colors({ base: '#ffffff', old: '#123456' })])
    const again = generateFromTokens(first.themeJson, [colors({ base: '#ffffff', old: '#123456' })])
    expect(again.changed).toEqual([])
    expect(again.themeJson).toBe(first.themeJson)
  })

  it('writes nothing when a token file has an error', () => {
    const result = generateFromTokens(THEME, [{ path: 'tokens/color.json', text: '{' }])
    expect(result.themeJson).toBe(THEME)
    expect(result.changed).toEqual([])
    expect(result.css).toBe('')
  })

  it('renders WordPress preset custom properties', () => {
    const css = presetsToCss({
      palette: [{ slug: 'base', name: 'Base', color: '#fff' }],
      fontFamilies: [{ slug: 'body', name: 'Body', fontFamily: 'Inter, sans-serif' }],
      fontSizes: [{ slug: 'xLarge', name: 'X', size: '2rem', fluid: false }],
      spacingSizes: [{ slug: '20', name: '20', size: 'clamp(1rem, 2vw, 2rem)' }],
      contrastPairs: [],
    })
    expect(css).toContain(
      ':root {\n  --wp--preset--color--base: #fff;\n  --wp--preset--font-family--body: Inter, sans-serif;\n  --wp--preset--font-size--x-large: 2rem;\n  --wp--preset--spacing--20: clamp(1rem, 2vw, 2rem);\n}\n'
    )
  })
})

describe('contrast checks', () => {
  it('computes WCAG ratios', () => {
    const black = parseColor('#000')!
    const white = parseColor('rgb(255 255 255)')!
    expect(contrastRatio(black, white)).toBeCloseTo(21, 5)
    expect(contrastRatio(parseColor('#777777')!, white)).toBeCloseTo(4.48, 2)
    expect(parseColor('rgba(0, 0, 0, 50%)')).toEqual({ r: 0, g: 0, b: 0, a: 0.5 })
    expect(parseColor('hsl(0 0% 0%)')).toBeNull()
  })

  it('warns below 4.5:1 for text and 3:1 for large text and UI', () => {
    const result = generateFromTokens(THEME, [
      colors({ base: '#ffffff', gray: '#777777', light: '#999999' }, [
        ['gray', 'base'],
        ['gray', 'base', 'large'],
        ['light', 'base', 'ui'],
      ]),
    ])
    expect(result.diagnostics.map((d) => d.message)).toEqual([
      // 4.478 rounds down, so a near miss never prints as 4.48 or 4.50.
      'contrast "gray" on "base" is 4.47:1, below WCAG AA 4.5:1 for text',
      'contrast "light" on "base" is 2.84:1, below WCAG AA 3:1 for UI components',
    ])
    expect(result.diagnostics.every((d) => d.level === 'warning')).toBe(true)
    expect(result.changed).toEqual(['settings.color.palette'])
  })

  it('warns about pairs it cannot check', () => {
    const palette = [
      { slug: 'a', name: 'a', color: 'var(--x)' },
      { slug: 'b', name: 'b', color: '#ffffff80' },
      { slug: 'c', name: 'c', color: '#000' },
    ]
    const codes = checkContrast(palette, [
      { foreground: 'a', background: 'c', level: 'text' },
      { foreground: 'b', background: 'c', level: 'text' },
      { foreground: 'c', background: 'missing', level: 'text' },
    ]).map((d) => d.code)
    // "b" is translucent, so it is composited over "c" and checked (and passes).
    expect(codes).toEqual(['contrast-unchecked', 'contrast-unknown-color'])
  })

  it('composites a translucent foreground over its background', () => {
    const white = parseColor('#ffffff')!
    expect(compositeOver(parseColor('#00000080')!, white)).toEqual({
      r: 127,
      g: 127,
      b: 127,
      a: 1,
    })
    const palette = [
      { slug: 'base', name: 'Base', color: '#ffffff' },
      // Black at 30% over white is about #b3b3b3: 2.10:1.
      { slug: 'faint', name: 'Faint', color: 'rgba(0, 0, 0, 0.3)' },
      // Black at 80% over white is about #333333: 12.6:1.
      { slug: 'ink', name: 'Ink', color: 'rgb(0 0 0 / 80%)' },
    ]
    const messages = checkContrast(palette, [
      { foreground: 'faint', background: 'base', level: 'text' },
      { foreground: 'ink', background: 'base', level: 'text' },
    ]).map((d) => d.message)
    expect(messages).toEqual(['contrast "faint" on "base" is 2.10:1, below WCAG AA 4.5:1 for text'])
  })

  it('composites a translucent background over the page background, or reports it unchecked', () => {
    const palette = [
      { slug: 'text', name: 'Text', color: '#ffffff' },
      { slug: 'scrim', name: 'Scrim', color: '#00000080' },
    ]
    const pair = [{ foreground: 'text', background: 'scrim', level: 'text' as const }]
    expect(checkContrast(palette, pair).map((d) => d.code)).toEqual(['contrast-unchecked'])
    // Over black the scrim is black: 21:1. Over white it is mid gray: about 4:1.
    expect(checkContrast(palette, pair, { pageBackground: '#000000' })).toEqual([])
    expect(checkContrast(palette, pair, { pageBackground: '#ffffff' }).map((d) => d.code)).toEqual([
      'contrast',
    ])
  })
})

describe('derived contrast pairs', () => {
  const styles = {
    color: {
      text: 'var(--wp--preset--color--contrast)',
      background: 'var(--wp--preset--color--base)',
    },
    elements: {
      link: { color: { text: 'var:preset|color|pale' } },
      button: {
        color: { text: 'var(--wp--preset--color--base)', background: '#777777' },
      },
      h1: { color: { text: '#888888' } },
      caption: { typography: { fontSize: '12px' } },
      cite: { color: { text: 'var(--wp--preset--color--missing)' } },
    },
  }
  const palette = [
    { slug: 'base', name: 'Base', color: '#ffffff' },
    { slug: 'contrast', name: 'Contrast', color: '#000000' },
    { slug: 'pale', name: 'Pale', color: '#aaaaaa' },
  ]

  it('reads root text on background and each element on its own or the root background', () => {
    expect(deriveContrastPairs(styles)).toEqual([
      {
        source: 'styles.color',
        foreground: styles.color.text,
        background: styles.color.background,
        level: 'text',
      },
      {
        source: 'styles.elements.link',
        foreground: 'var:preset|color|pale',
        background: styles.color.background,
        level: 'text',
      },
      {
        source: 'styles.elements.button',
        foreground: 'var(--wp--preset--color--base)',
        background: '#777777',
        level: 'text',
      },
      {
        source: 'styles.elements.h1',
        foreground: '#888888',
        background: styles.color.background,
        level: 'large',
      },
      {
        source: 'styles.elements.cite',
        foreground: 'var(--wp--preset--color--missing)',
        background: styles.color.background,
        level: 'text',
      },
    ])
    expect(deriveContrastPairs(undefined)).toEqual([])
  })

  it('resolves preset references through the palette by kebab-case slug', () => {
    const camel = [{ slug: 'brandDark', name: 'Brand', color: '#111111' }]
    expect(resolveStyleColor('var(--wp--preset--color--brand-dark)', camel)).toEqual({
      slug: 'brandDark',
      color: '#111111',
    })
    expect(resolveStyleColor('#abc', camel)).toEqual({ color: '#abc' })
    expect(resolveStyleColor('var:preset|color|nope', camel)).toBeNull()
  })

  it('checks the derived pairs and skips ones already declared', () => {
    const messages = checkDerivedContrast(palette, styles, [
      { foreground: 'pale', background: 'base', level: 'text' },
    ]).map((d) => d.message)
    // The link pair is declared, so only the declared check reports it. The h1 (#888888,
    // 3.54:1) passes as large text.
    expect(messages).toEqual([
      'contrast styles.elements.button "base" on "#777777" is 4.47:1, below WCAG AA 4.5:1 for text',
      'contrast styles.elements.cite "var(--wp--preset--color--missing)" on "base" was not checked: it refers to a color that is not in the palette',
    ])
  })

  it('runs from generateFromTokens on theme.json styles', () => {
    const themeJson = JSON.stringify({
      version: 3,
      settings: { color: { palette: [] } },
      styles: {
        elements: { link: { color: { text: 'var(--wp--preset--color--gray)' } } },
        color: { background: 'var(--wp--preset--color--base)' },
      },
    })
    const result = generateFromTokens(themeJson, [colors({ base: '#ffffff', gray: '#999999' })])
    expect(contrastFailures(result.diagnostics).map((d) => d.message)).toEqual([
      'contrast styles.elements.link "gray" on "base" is 2.84:1, below WCAG AA 4.5:1 for text',
    ])
  })
})

describe('contrastMode', () => {
  it('fails in CI and when enforced, warns elsewhere, and STRATAWP_CONTRAST wins', () => {
    expect(contrastMode({})).toBe('warn')
    expect(contrastMode({ CI: 'true' })).toBe('error')
    expect(contrastMode({ CI: '1' })).toBe('error')
    expect(contrastMode({ CI: 'false' })).toBe('warn')
    expect(contrastMode({ CI: '0' })).toBe('warn')
    expect(contrastMode({}, { enforce: true })).toBe('error')
    expect(contrastMode({ CI: 'true', STRATAWP_CONTRAST: 'warn' })).toBe('warn')
    expect(contrastMode({ STRATAWP_CONTRAST: 'warn' }, { enforce: true })).toBe('warn')
    expect(contrastMode({ STRATAWP_CONTRAST: 'ERROR' })).toBe('error')
  })
})

describe('core slug collisions', () => {
  const sections = {
    palette: [{ slug: 'black', name: 'Black', color: '#000' }],
    fontSizes: [{ slug: 'small', name: 'Small', size: '14px' }],
    spacingSizes: [{ slug: '20', name: '20', size: '1rem' }],
    fontFamilies: [{ slug: 'system', name: 'System', fontFamily: 'system-ui' }],
    contrastPairs: [],
  }

  it('warns while the section keeps WordPress defaults', () => {
    const messages = checkCoreSlugs(sections, {}).map((d) => d.message)
    expect(messages).toHaveLength(3)
    expect(messages[0]).toContain('palette slug "black" is a WordPress default')
    expect(messages[0]).toContain('settings.color.defaultPalette is on')
    expect(messages[1]).toContain('fontSizes slug "small"')
    expect(messages[2]).toContain('spacingSizes slug "20"')
  })

  it('is quiet when the defaults are off', () => {
    const settings = {
      color: { defaultPalette: false },
      typography: { defaultFontSizes: false },
      spacing: { defaultSpacingSizes: false },
    }
    expect(checkCoreSlugs(sections, settings)).toEqual([])
  })
})

describe('runTokens', () => {
  let dir = ''
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  })

  const theme = () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-tokens-'))
    fs.writeFileSync(path.join(dir, 'theme.json'), THEME)
    fs.mkdirSync(path.join(dir, 'tokens', 'sets'), { recursive: true })
    fs.writeFileSync(
      path.join(dir, 'tokens', 'sets', 'color.json'),
      JSON.stringify({ color: { $type: 'color', base: { $value: '#ffffff' } } })
    )
    fs.writeFileSync(path.join(dir, 'tokens', '$themes.json'), '[]')
    return dir
  }

  it('reads token files recursively and skips Tokens Studio metadata', () => {
    expect(readTokenFiles(theme()).map((f) => f.path)).toEqual(['tokens/sets/color.json'])
  })

  it('writes theme.json and the CSS file', () => {
    const root = theme()
    const result = runTokens({ themeDir: root, css: 'dist/tokens.css' })
    expect(result.written).toEqual(['theme.json', 'dist/tokens.css'])
    const written = JSON.parse(fs.readFileSync(path.join(root, 'theme.json'), 'utf8'))
    expect(written.settings.color.palette).toEqual([
      { slug: 'base', color: '#ffffff', name: 'base' },
    ])
    expect(fs.readFileSync(path.join(root, 'dist/tokens.css'), 'utf8')).toContain(
      '--wp--preset--color--base: #ffffff;'
    )
    expect(runTokens({ themeDir: root, css: 'dist/tokens.css' }).written).toEqual([])
  })

  it('writes nothing in check mode', () => {
    const root = theme()
    const result = runTokens({ themeDir: root, css: 'dist/tokens.css', check: true })
    expect(result.changed).toEqual(['settings.color.palette'])
    expect(result.written).toEqual([])
    expect(fs.readFileSync(path.join(root, 'theme.json'), 'utf8')).toBe(THEME)
    expect(fs.existsSync(path.join(root, 'dist'))).toBe(false)
  })

  it('reports a missing token folder without writing', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-tokens-'))
    fs.writeFileSync(path.join(dir, 'theme.json'), THEME)
    const result = runTokens({ themeDir: dir, css: 'dist/tokens.css' })
    expect(result.missing).toBe(true)
    expect(result.written).toEqual([])
  })
})

describe('the basic example theme', () => {
  it('reproduces its theme.json byte for byte, with no warnings', () => {
    const themeJson = fs.readFileSync(path.join(basicTheme, 'theme.json'), 'utf8')
    const result = generateFromTokens(themeJson, readTokenFiles(basicTheme))
    expect(result.diagnostics).toEqual([])
    expect(result.changed).toEqual([])
    expect(result.themeJson).toBe(themeJson)
    expect(result.sections.palette).toHaveLength(5)
    expect(result.sections.fontSizes).toHaveLength(9)
    expect(result.sections.fontFamilies).toHaveLength(2)
    expect(result.sections.spacingSizes).toHaveLength(5)
    expect(result.sections.gradients).toHaveLength(1)
    expect(result.sections.shadows).toHaveLength(2)
  })
})

describe('gradient generation', () => {
  it('rewrites settings.color.gradients and adds gradient custom properties', () => {
    const themeJson = `{
  "version": 3,
  "settings": {
    "color": {
      "gradients": [
        { "slug": "old", "name": "Old", "gradient": "linear-gradient(red, blue)" }
      ]
    }
  }
}
`
    const result = generateFromTokens(themeJson, [
      {
        path: 'tokens/color.json',
        text: JSON.stringify({ color: { $type: 'color', primary: { $value: '#0000ff' } } }),
      },
      {
        path: 'tokens/gradient.json',
        text: JSON.stringify({
          gradient: {
            $type: 'gradient',
            fade: {
              $value: [
                { color: '{color.primary}', position: 0 },
                { color: '#ffffff', position: 1 },
              ],
              $description: 'Fade',
            },
          },
        }),
      },
    ])
    expect(result.diagnostics).toEqual([])
    expect(result.changed).toContain('settings.color.gradients')
    expect(JSON.parse(result.themeJson).settings.color.gradients).toEqual([
      {
        slug: 'fade',
        name: 'Fade',
        gradient: 'linear-gradient(180deg, var(--wp--preset--color--primary) 0%, #ffffff 100%)',
      },
    ])
    expect(result.css).toContain(
      '--wp--preset--gradient--fade: linear-gradient(180deg, var(--wp--preset--color--primary) 0%, #ffffff 100%);'
    )
  })

  it('warns about a WordPress default gradient slug while defaultGradients is on', () => {
    const result = generateFromTokens('{"version": 3}', [
      {
        path: 'tokens/gradient.json',
        text: JSON.stringify({
          gradient: {
            $type: 'gradient',
            midnight: {
              $value: [
                { color: '#000', position: 0 },
                { color: '#fff', position: 1 },
              ],
            },
          },
        }),
      },
    ])
    expect(result.diagnostics.map((d) => d.code)).toEqual(['core-slug'])
  })
})

describe('shadow generation', () => {
  it('rewrites settings.shadow.presets and adds shadow custom properties', () => {
    const themeJson = `{
  "version": 3,
  "settings": {
    "shadow": {
      "defaultPresets": false,
      "presets": [ { "name": "Old", "shadow": "0 0 1px #000", "slug": "old" } ]
    }
  }
}
`
    const result = generateFromTokens(themeJson, [
      {
        path: 'tokens/color.json',
        text: JSON.stringify({ color: { $type: 'color', contrast: { $value: '#111111' } } }),
      },
      {
        path: 'tokens/shadow.json',
        text: JSON.stringify({
          shadow: {
            $type: 'shadow',
            soft: {
              $value: { color: '{color.contrast}', offsetX: '0', offsetY: '4px', blur: '12px' },
              $description: 'Soft',
            },
          },
        }),
      },
    ])
    expect(result.diagnostics).toEqual([])
    expect(result.changed).toContain('settings.shadow.presets')
    const shadow = JSON.parse(result.themeJson).settings.shadow
    expect(shadow.defaultPresets).toBe(false)
    // New entries copy the key order of the list's first entry.
    expect(shadow.presets).toEqual([
      { name: 'Soft', shadow: '0 4px 12px var(--wp--preset--color--contrast)', slug: 'soft' },
    ])
    expect(Object.keys(shadow.presets[0])).toEqual(['name', 'shadow', 'slug'])
    expect(result.css).toContain(
      '--wp--preset--shadow--soft: 0 4px 12px var(--wp--preset--color--contrast);'
    )
  })

  it('warns about a WordPress default shadow slug while defaultPresets is on', () => {
    const shadowFile = {
      path: 'tokens/shadow.json',
      text: JSON.stringify({
        shadow: {
          $type: 'shadow',
          natural: { $value: { color: '#000', offsetX: '0', offsetY: '0', blur: '4px' } },
        },
      }),
    }
    const on = generateFromTokens('{"version": 3}', [shadowFile])
    expect(on.diagnostics.map((d) => d.code)).toEqual(['core-slug'])
    expect(on.diagnostics[0].message).toContain('settings.shadow.defaultPresets')
    const off = generateFromTokens(
      '{"version": 3, "settings": {"shadow": {"defaultPresets": false}}}',
      [shadowFile]
    )
    expect(off.diagnostics).toEqual([])
  })
})
