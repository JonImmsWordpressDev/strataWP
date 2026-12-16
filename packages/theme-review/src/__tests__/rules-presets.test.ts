import { afterEach, describe, expect, it } from 'vitest'
import { RULES } from '../rules'
import { definedPresetSlugs, THEME_014 } from '../rules/presets'
import { cleanupThemes, goodBlockFiles } from './helpers'
import { runRule } from './rule-helpers'

afterEach(cleanupThemes)

const themeJson = (settings: unknown) =>
  JSON.stringify({ $schema: 'https://schemas.wp.org/trunk/theme.json', version: 3, settings })

const files = (settings: unknown, extra: Record<string, string> = {}) => ({
  ...goodBlockFiles(),
  'theme.json': themeJson(settings),
  ...extra,
})

describe('THEME-014 undefined preset slugs', () => {
  it('flags an undefined colour slug with file and line', () => {
    const results = runRule(
      THEME_014,
      files(
        {
          color: {
            defaultPalette: false,
            palette: [{ slug: 'base', color: '#fff', name: 'Base' }],
          },
        },
        {
          'patterns/x.php': `<?php\n/**\n * Title: X\n */\n?>\n<!-- wp:group {"style":{"color":{"background":"var:preset|color|background"}}} -->\n`,
        }
      )
    )
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ file: 'patterns/x.php', line: 6 })
    expect(results[0].message).toBe('Unknown color preset "background"; theme.json defines: base')
  })

  it('accepts slugs defined at the root or under settings.blocks', () => {
    const results = runRule(
      THEME_014,
      files(
        {
          color: { defaultPalette: false, palette: [{ slug: 'base' }] },
          blocks: { 'core/button': { color: { palette: [{ slug: 'accent' }] } } },
        },
        { 'patterns/x.php': 'var:preset|color|base var:preset|color|accent\n' }
      )
    )
    expect(results).toEqual([])
  })

  it('skips a type while WordPress defaults are on', () => {
    const results = runRule(THEME_014, files({}, { 'patterns/x.php': 'var:preset|spacing|40\n' }))
    expect(results).toEqual([])
    expect(definedPresetSlugs(JSON.parse(themeJson({}))).get('spacing')).toBeNull()
  })

  it('scans nested patterns, templates, parts and styles', () => {
    const settings = { spacing: { defaultSpacingSizes: false, spacingSizes: [{ slug: 'small' }] } }
    const results = runRule(
      THEME_014,
      files(settings, {
        'patterns/woocommerce/a.php': 'var:preset|spacing|40',
        'templates/page.html': 'var:preset|spacing|50',
        'parts/header.html': 'var:preset|spacing|60',
        'styles/dark.json': '"var:preset|spacing|30"',
      })
    )
    expect(results.map((r) => r.file).sort()).toEqual([
      'parts/header.html',
      'patterns/woocommerce/a.php',
      'styles/dark.json',
      'templates/page.html',
    ])
  })

  it('always checks font families', () => {
    const results = runRule(
      THEME_014,
      files(
        { typography: { fontFamilies: [{ slug: 'body' }] } },
        {
          'patterns/x.php': 'var:preset|font-family|heading',
        }
      )
    )
    expect(results).toHaveLength(1)
    expect(results[0].message).toContain('font-family preset "heading"')
  })

  it('gives no findings for an invalid theme.json', () => {
    expect(
      runRule(THEME_014, {
        ...goodBlockFiles(),
        'theme.json': '{',
        'patterns/x.php': 'var:preset|font-family|x',
      })
    ).toEqual([])
  })

  it('is registered after THEME-013', () => {
    const ids = RULES.map((r) => r.id)
    expect(ids.indexOf('THEME-014')).toBe(ids.indexOf('THEME-013') + 1)
  })
})
