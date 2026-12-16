import { describe, it, expect } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import { THEME_DIRS, splitTopLevel, topLevelRules } from './test-utils/scss'

/**
 * The theme SCSS leaves what `theme.json` styles (root typography and colours,
 * headings, links, quotes) to `theme.json`, so the editor canvas, which
 * loads `theme.json` but not the front-end SCSS, looks the same.
 */

const QUOTE_TEXT_COLOR =
  'color-mix(in srgb, var(--wp--preset--color--contrast) 70%, var(--wp--preset--color--base))'

/** The fluid type maximum must stay within the parity canvas width. */
const PARITY_CANVAS_MAX = 1600

const read = (file: string) => fs.readFileSync(file, 'utf8')

/** Every `.scss` file under `dir`, recursively. */
function scssFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return scssFiles(full)
    return entry.name.endsWith('.scss') ? [full] : []
  })
}

/** The comma-separated entries of a selector, after unwrapping one `:where(…)`. */
function selectorEntries(selector: string): string[] {
  const unwrapped = /^:where\((.*)\)$/.exec(selector)
  return splitTopLevel(unwrapped ? unwrapped[1] : selector)
}

/** Property checks: a trailing `*` matches any property with that prefix. */
const matches = (prop: string, forbidden: string[]) =>
  forbidden.some((name) =>
    name.endsWith('*') ? prop.startsWith(name.slice(0, -1)) : prop === name
  )

/** Elements whose look `theme.json` owns, and the properties SCSS must not set on them. */
const OWNED_BY_THEME_JSON: Array<{ elements: string[]; props: string[] }> = [
  {
    elements: ['body'],
    props: ['font-family', 'font-size', 'line-height', 'color', 'background-color'],
  },
  // The post-content wrapper (`core/post-content` renders it with the
  // `entry-content` class on both sides) inherits the root typography. The
  // editor never loads the front-end SCSS, so a value set here shows only on
  // the front end and overrides Global Styles there.
  {
    elements: ['.entry-content'],
    props: ['font-family', 'font-size', 'line-height', 'color'],
  },
  {
    elements: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
    props: ['font-family', 'font-size', 'font-weight', 'line-height', 'color'],
  },
  { elements: ['a'], props: ['color'] },
  // The page and single templates and the posts pattern render
  // `<article class="wp-block-group">`; its spacing and border come from
  // block attributes. A bare `article` rule reached only the front end.
  { elements: ['article'], props: ['margin*', 'padding*', 'border*'] },
  { elements: ['blockquote'], props: ['font-style', 'color', 'border*', 'padding*'] },
]

describe.each(THEME_DIRS)('$label', ({ label, theme, dir }) => {
  it(`${label} SCSS leaves root, heading, link and quote styling to theme.json`, () => {
    const files = scssFiles(path.join(dir, 'src', 'scss'))
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      for (const rule of topLevelRules(read(file))) {
        const entries = rule.selectors.flatMap(selectorEntries)
        for (const { elements, props } of OWNED_BY_THEME_JSON) {
          if (!entries.some((entry) => elements.includes(entry))) continue
          const where = `${path.relative(dir, file)}: ${rule.selectors.join(', ')}`
          expect(
            rule.props.filter((prop) => matches(prop, props)),
            where
          ).toEqual([])
        }
      }
    }
  })

  it.skipIf(theme === 'basic-theme')(
    `${label} quote and pullquote carry the quote look in theme.json`,
    () => {
      const blocks = fs.readJsonSync(path.join(dir, 'theme.json')).styles?.blocks ?? {}
      for (const block of ['core/quote', 'core/pullquote']) {
        expect(blocks[block]?.typography?.fontStyle, `${block} fontStyle`).toBe('italic')
      }
      expect(blocks['core/quote']?.color?.text, 'core/quote color.text').toBe(QUOTE_TEXT_COLOR)
      // Core's pullquote CSS (`.wp-block-pullquote blockquote, .wp-block-pullquote p
      // { color: inherit }`) kept the old bare `blockquote` colour off pullquote
      // text, so it stays the inherited text colour and the front end is unchanged.
      expect(blocks['core/pullquote']?.color?.text, 'core/pullquote color.text').toBeUndefined()
    }
  )

  // Regression guard: passes today (every wideSize is 1200px) and keeps a
  // later theme.json edit from pushing fluid type past the parity canvas.
  it(`${label} fluid type reaches its maximum inside the parity canvas`, () => {
    const settings = fs.readJsonSync(path.join(dir, 'theme.json')).settings ?? {}
    const fluid = settings.typography?.fluid
    const max: unknown =
      (typeof fluid === 'object' ? fluid?.maxViewportWidth : undefined) ?? settings.layout?.wideSize
    const px = /^(\d+(?:\.\d+)?)px$/.exec(String(max))
    expect(px, `fluid maximum ${String(max)} is in px`).not.toBeNull()
    expect(Number(px?.[1])).toBeLessThanOrEqual(PARITY_CANVAS_MAX)
  })
})
