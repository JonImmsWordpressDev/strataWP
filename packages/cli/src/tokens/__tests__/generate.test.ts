import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkContrast, checkCoreSlugs, contrastRatio, parseColor } from '../checks'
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
    expect(codes).toEqual(['contrast-unchecked', 'contrast-unchecked', 'contrast-unknown-color'])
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
  })
})
