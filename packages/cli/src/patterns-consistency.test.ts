import { describe, it, expect } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import { fileURLToPath } from 'url'
import { THEME_DIRS } from './test-utils/scss'

/**
 * Pattern markup checks shared by the six themes (three examples and their
 * bundled template twins).
 *
 * The dark look of a section comes from the `section-dark` block style
 * (`styles/section-dark.json`), not from a second copy of each pattern. A
 * `<name>-dark` slug stays registered, so saved content and templates that
 * reference it still render, but it is hidden from the inserter and wraps
 * the light pattern in a dark section.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.join(__dirname, '..', '..', '..')

/** Every pattern that has a `<name>-dark` twin. */
export const DARK_PATTERNS: string[] = [
  'author-box',
  'boxes-three',
  'boxes-two',
  'cta-button',
  'cta-stacked',
  'footer-default',
  'footer-mega',
  'footer-stacked',
  'footer-three-columns',
  'header-default',
  'header-notification-bar',
  'newsletter-signup',
  'pricing-four-columns',
  'pricing-three-columns',
  'pricing-two-columns',
  'product-box',
  'testimonials',
  'testimonials-image',
]

/**
 * Dark twins that darken their inner cards rather than the whole section.
 * They stay full copies (Jon, 2026-12-13), so their look does not change.
 */
export const DARK_FULL_COPIES: string[] = [
  'boxes-two',
  'boxes-three',
  'cta-stacked',
  'pricing-two-columns',
  'pricing-three-columns',
  'pricing-four-columns',
  'testimonials',
  'testimonials-image',
]

const SECTION_BLOCK_TYPES = ['core/group', 'core/columns', 'core/column']

const read = (file: string) => fs.readFileSync(file, 'utf8')

/** The pattern namespace of a theme, e.g. `strata-basic` for `basic-theme`. */
const namespaceOf = (theme: string) => `strata-${theme.replace(/-theme$/, '')}`

/** A header field (`Slug`, `Inserter`, …) from a pattern's docblock. */
function headerField(source: string, field: string): string | undefined {
  const match = new RegExp(`^\\s*\\*\\s*${field}:\\s*(.+?)\\s*$`, 'm').exec(source)
  return match?.[1]
}

/** The block markup after the PHP header. */
function markupOf(source: string): string {
  const end = source.indexOf('?>')
  return end === -1 ? source : source.slice(end + 2)
}

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The `align` of the first block in some markup, if it sets one. */
function firstBlockAlign(markup: string): string | undefined {
  const clean = markup.replace(/<\?php.*?\?>/gs, 'X')
  const match = /<!--\s+wp:[a-z0-9/-]+\s+(?:(\{.*?\})\s+)?\/?-->/s.exec(clean)
  if (!match?.[1]) return undefined
  return (JSON.parse(match[1]) as { align?: string }).align
}

/** The markup of a `<name>-dark` alias, collapsed. */
function aliasMarkup(ns: string, name: string, align: string | undefined): string {
  const attrs = JSON.stringify({
    ...(align ? { align } : {}),
    className: 'is-style-section-dark',
    layout: { type: 'default' },
  })
  const classes = ['wp-block-group', ...(align ? [`align${align}`] : []), 'is-style-section-dark']
  return collapse(`
    <!-- wp:group ${attrs} -->
    <div class="${classes.join(' ')}">
      <!-- wp:pattern {"slug":"${ns}/${name}"} /-->
    </div>
    <!-- /wp:group -->
  `)
}

describe('aliasMarkup', () => {
  it('copies the align into the attributes and the classes, and leaves it out when unset', () => {
    expect(aliasMarkup('ns', 'x', 'full')).toBe(
      '<!-- wp:group {"align":"full","className":"is-style-section-dark","layout":{"type":"default"}} --> ' +
        '<div class="wp-block-group alignfull is-style-section-dark"> ' +
        '<!-- wp:pattern {"slug":"ns/x"} /--> </div> <!-- /wp:group -->'
    )
    expect(aliasMarkup('ns', 'x', undefined)).toBe(
      '<!-- wp:group {"className":"is-style-section-dark","layout":{"type":"default"}} --> ' +
        '<div class="wp-block-group is-style-section-dark"> ' +
        '<!-- wp:pattern {"slug":"ns/x"} /--> </div> <!-- /wp:group -->'
    )
  })
})

describe.each(THEME_DIRS)('$label', ({ label, theme, dir }) => {
  const ns = namespaceOf(theme)
  const pattern = (name: string) => path.join(dir, 'patterns', `${name}.php`)

  it(`${label} defines the dark section style for groups and columns`, () => {
    const file = path.join(dir, 'styles', 'section-dark.json')
    expect(fs.existsSync(file), 'styles/section-dark.json exists').toBe(true)
    const style = fs.readJsonSync(file)
    expect(style.$schema).toBe('https://schemas.wp.org/trunk/theme.json')
    expect(style.version).toBe(3)
    expect(style.title).toBe('Dark')
    expect(style.slug).toBe('section-dark')
    expect(style.blockTypes).toEqual(SECTION_BLOCK_TYPES)
    expect(style.styles?.color).toEqual({
      background: 'var:preset|color|contrast',
      text: 'var:preset|color|base',
    })
    const elements = style.styles?.elements ?? {}
    expect(elements.link?.color?.text).toBe('var:preset|color|base')
    expect(elements.heading?.color?.text).toBe('var:preset|color|base')
    expect(elements.button?.color).toEqual({
      background: 'var:preset|color|base',
      text: 'var:preset|color|contrast',
    })
  })

  it(`${label} keeps every dark slug as a hidden alias of its light pattern`, () => {
    for (const name of DARK_PATTERNS.filter((n) => !DARK_FULL_COPIES.includes(n))) {
      const dark = read(pattern(`${name}-dark`))
      expect(headerField(dark, 'Slug'), `${name}-dark Slug`).toBe(`${ns}/${name}-dark`)
      expect(headerField(dark, 'Inserter'), `${name}-dark Inserter`).toBe('no')

      expect(fs.existsSync(pattern(name)), `${name}.php exists`).toBe(true)
      const light = read(pattern(name))
      expect(headerField(light, 'Slug'), `${name} Slug`).toBe(`${ns}/${name}`)

      const align = firstBlockAlign(markupOf(light))
      expect(collapse(markupOf(dark)), `${name}-dark markup`).toBe(aliasMarkup(ns, name, align))
    }
  })

  it(`${label} hides the dark full copies from the inserter`, () => {
    expect(DARK_FULL_COPIES.every((name) => DARK_PATTERNS.includes(name))).toBe(true)
    for (const name of DARK_FULL_COPIES) {
      const dark = read(pattern(`${name}-dark`))
      expect(headerField(dark, 'Slug'), `${name}-dark Slug`).toBe(`${ns}/${name}-dark`)
      expect(headerField(dark, 'Inserter'), `${name}-dark Inserter`).toBe('no')
      const markup = markupOf(dark)
      expect(markup, `${name}-dark is a full copy`).not.toContain('wp:pattern')
      expect(collapse(markup)).not.toBe(
        aliasMarkup(ns, name, firstBlockAlign(markupOf(read(pattern(name)))))
      )
    }
  })

  it(`${label} light section patterns let borders follow the text colour`, () => {
    for (const name of DARK_PATTERNS) {
      const light = read(pattern(name))
      expect(light, `${name}.php borderColor`).not.toContain('"borderColor":"contrast"')
      expect(light, `${name}.php border class`).not.toContain('has-contrast-border-color')
    }
  })
})

/** Block markup files of a theme: patterns, block templates and parts. */
function blockMarkupFiles(dir: string): string[] {
  const walk = (d: string): string[] =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(d, entry.name)
      return entry.isDirectory() ? walk(full) : [full]
    })
  const under = (sub: string, ext: string) =>
    fs.existsSync(path.join(dir, sub))
      ? walk(path.join(dir, sub)).filter((f) => f.endsWith(ext))
      : []
  const flat = (sub: string, ext: string) =>
    under(sub, ext).filter((f) => path.dirname(f) === path.join(dir, sub))
  return [...under('patterns', '.php'), ...flat('templates', '.html'), ...flat('parts', '.html')]
}

/** The parsed JSON of every block comment in some markup (PHP tags become "X"). */
function blockAttributes(source: string): Array<Record<string, any>> {
  // PHP inside a JSON string becomes plain text; PHP standing alone becomes a string.
  const clean = source.replace(/(?<=")<\?php.*?\?>(?=")/gs, 'X').replace(/<\?php.*?\?>/gs, '"X"')
  const parsed: Array<Record<string, any>> = []
  for (const m of clean.matchAll(/<!--\s+wp:[a-z0-9/-]+\s+(\{.*?\})\s+\/?-->/gs)) {
    try {
      parsed.push(JSON.parse(m[1]))
    } catch (error) {
      // WordPress drops every attribute of a comment whose JSON is invalid, so fail loudly.
      throw new Error(`Unparseable block comment JSON: ${m[1].slice(0, 120)} (${error})`)
    }
  }
  return parsed
}

const DEAD_CLASSES = [
  'site-content',
  'stacked',
  'welcome',
  'post-meta',
  'entry-footer',
  'entry-comments',
  'is-style-outline-background',
]

describe.each(THEME_DIRS)('$label markup', ({ label, dir }) => {
  const files = blockMarkupFiles(dir)

  it(`${label} uses only named spacing presets`, () => {
    for (const file of files) {
      const source = read(file)
      expect(source, path.relative(dir, file)).not.toMatch(/var:preset\|spacing\|\d/)
      expect(source, path.relative(dir, file)).not.toMatch(/--wp--preset--spacing--\d/)
    }
  })

  it(`${label} keeps colours in block attributes, not in style`, () => {
    for (const file of files) {
      for (const attrs of blockAttributes(read(file))) {
        const style = attrs.style ?? {}
        const where = path.relative(dir, file)
        expect(style.backgroundColor, `${where} style.backgroundColor`).toBeUndefined()
        const text = style.color?.text
        const literal = typeof text === 'string' && !text.startsWith('var:preset|')
        expect(literal, `${where} literal style.color.text`).toBe(false)
      }
    }
  })

  it(`${label} has no dead classNames`, () => {
    const dead = new RegExp(
      `(?:"className":"[^"]*|\\bclass="[^"]*)(?<![\\w-])(?:${DEAD_CLASSES.join('|')})(?![\\w-])`
    )
    for (const file of files) {
      expect(read(file), path.relative(dir, file)).not.toMatch(dead)
    }
  })
})

describe('packaging', () => {
  it('release zip and deploy ship styles/', () => {
    const release = read(path.join(repoRoot, '.github', 'workflows', 'release-theme.yml'))
    expect(release).toContain('"${THEME_DIR}"/styles')
    const deploy = read(path.join(repoRoot, 'packages', 'cli', 'src', 'utils', 'deploy-config.ts'))
    expect(deploy).toContain("'styles/**'")
  })
})
