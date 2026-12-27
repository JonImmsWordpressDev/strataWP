import { describe, it, expect } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import { fileURLToPath } from 'url'
import { THEME_DIRS } from './test-utils/scss'
import {
  firstBlockAttributes,
  hasLogoBesideTitle,
  unlockedTemplateBlocks,
} from './test-utils/markup'
import { shouldBundle } from './commands/bundle'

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

/** Copy-heavy sections whose structure is fixed: editors change text, links and images only. */
export const CONTENT_ONLY_PATTERNS: string[] = [
  'hero-one-column',
  'hero-two-columns',
  'cta-button',
  'cta-stacked',
  'boxes-two',
  'boxes-three',
  'testimonials',
  'testimonials-image',
  'pricing-two-columns',
  'pricing-three-columns',
  'pricing-four-columns',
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

type ImageAttrs = {
  aspectRatio?: string
  scale?: string
  width?: string | number
  height?: string | number
}

const px = (value: string | number) => (typeof value === 'number' ? `${value}px` : value)

/** Serialises a style object the way React does: kebab-case, `;`-joined, empty values left out. */
function styleString(style: Record<string, string | number | undefined>): string {
  return Object.entries(style)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(
      ([key, value]) =>
        `${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${px(value as string | number)}`
    )
    .join(';')
}

/** The `<img>` style that core/image `save()` writes in WordPress 6.7 (the floor). */
export function imageStyle67(attrs: ImageAttrs): string {
  const { aspectRatio, scale, width, height } = attrs
  return styleString({ aspectRatio, objectFit: scale, width, height })
}

/**
 * The `<img>` style that core/image `save()` writes in current WordPress,
 * which adds `height:auto` whenever a width is set without a height.
 */
export function imageStyleCurrent(attrs: ImageAttrs): string {
  const { aspectRatio, scale, width, height } = attrs
  const style: Record<string, string | number | undefined> = { aspectRatio, objectFit: scale }
  if (width !== undefined || height !== undefined) {
    if (width !== undefined) style.width = width
    style.height = height === undefined ? 'auto' : height
  }
  return styleString(style)
}

/**
 * Every core/image block in the sized shape (a string `width` attribute and
 * the size in the `<img>` style) with its parsed attributes and that style.
 * The older shape (a number `width` and `width`/`height` HTML attributes) is
 * matched by a deprecation in every supported version and is not listed.
 */
function sizedImages(source: string): Array<{ attrs: ImageAttrs; style: string | undefined }> {
  const clean = source.replace(/<\?php.*?\?>/gs, 'X')
  const images: Array<{ attrs: ImageAttrs; style: string | undefined }> = []
  for (const m of clean.matchAll(
    /<!--\s+wp:image\s+(\{.*?\})\s+-->\s*<figure[^>]*>\s*(?:<a[^>]*>\s*)?<img([^>]*)>/gs
  )) {
    const attrs = JSON.parse(m[1]) as ImageAttrs
    if (typeof attrs.width !== 'string' && typeof attrs.height !== 'string') continue
    images.push({ attrs, style: /\bstyle="([^"]*)"/.exec(m[2])?.[1] })
  }
  return images
}

describe('image save styles', () => {
  it('6.7 writes no height when only a width is set; current WordPress adds height:auto', () => {
    const attrs = { aspectRatio: '1', width: '100%' }
    expect(imageStyle67(attrs)).toBe('aspect-ratio:1;width:100%')
    expect(imageStyleCurrent(attrs)).toBe('aspect-ratio:1;width:100%;height:auto')
  })

  it('both write height:auto when the height attribute is auto', () => {
    const attrs = { aspectRatio: '8/5', width: '100%', height: 'auto' }
    expect(imageStyle67(attrs)).toBe('aspect-ratio:8/5;width:100%;height:auto')
    expect(imageStyleCurrent(attrs)).toBe('aspect-ratio:8/5;width:100%;height:auto')
  })
})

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

  // The editor marks a block invalid when its saved markup differs from what
  // save() writes. Sized images must match the save() of both the 6.7 floor
  // and current WordPress, so neither version flags them.
  it(`${label} sized images match the image save() of WordPress 6.7 and current`, () => {
    let count = 0
    for (const file of files) {
      for (const { attrs, style } of sizedImages(read(file))) {
        const where = `${path.relative(dir, file)} ${JSON.stringify(attrs)}`
        expect(style, `${where} (6.7)`).toBe(imageStyle67(attrs))
        expect(style, `${where} (current)`).toBe(imageStyleCurrent(attrs))
        count++
      }
    }
    expect(count).toBeGreaterThan(0)
  })

  // WordPress 6.7 reads a block's anchor from the root element's id and
  // ignores the comment. Current WordPress keeps the anchor in the comment
  // and save() writes it back as the id, so an anchor without the matching
  // id makes the block invalid there.
  it(`${label} writes every block anchor as the root element id`, () => {
    for (const file of files) {
      const clean = read(file).replace(/<\?php.*?\?>/gs, 'X')
      for (const m of clean.matchAll(/<!--\s+wp:[a-z0-9/-]+\s+(\{.*?\})\s+(\/?)-->/gs)) {
        const anchor = (JSON.parse(m[1]) as { anchor?: string }).anchor
        if (anchor === undefined) continue
        const where = `${path.relative(dir, file)} anchor ${anchor}`
        expect(m[2], `${where} is on a block with markup`).toBe('')
        const root = /^\s*<[a-z0-9]+([^>]*)>/.exec(clean.slice((m.index ?? 0) + m[0].length))
        expect(/\bid="([^"]*)"/.exec(root?.[1] ?? '')?.[1], where).toBe(anchor)
      }
    }
  })

  // core/button save() has written both classes since WordPress 6.1. The
  // older shape is still accepted through a deprecation, so the editor shows
  // and saves the new markup while the front end keeps the old one.
  it(`${label} button links carry the wp-element-button class`, () => {
    for (const file of files) {
      for (const m of read(file).matchAll(/\bclass="([^"]*\bwp-block-button__link\b[^"]*)"/g)) {
        expect(m[1].split(/\s+/), path.relative(dir, file)).toContain('wp-element-button')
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

/** The pattern categories WordPress core registers and the themes use as they are. */
export const CORE_PATTERN_CATEGORIES: string[] = [
  'call-to-action',
  'featured',
  'footer',
  'header',
  'posts',
  'testimonials',
]

/** The docblock headers of every pattern under `patterns/`, subfolders included. */
export function patternHeaders(
  dir: string
): Array<{ file: string; headers: Record<string, string> }> {
  const walk = (d: string): string[] =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(d, entry.name)
      return entry.isDirectory() ? walk(full) : [full]
    })
  const root = path.join(dir, 'patterns')
  if (!fs.existsSync(root)) return []
  return walk(root)
    .filter((file) => file.endsWith('.php'))
    .sort()
    .map((file) => {
      const source = read(file)
      const docblock = /\/\*\*(.*?)\*\//s.exec(source)?.[1] ?? ''
      const headers: Record<string, string> = {}
      for (const m of docblock.matchAll(/^\s*\*\s*([A-Za-z][A-Za-z ]*?):\s*(.+?)\s*$/gm)) {
        headers[m[1]] = m[2]
      }
      return { file: path.relative(dir, file), headers }
    })
}

describe.each(THEME_DIRS)('$label pattern headers', ({ label, dir }) => {
  it(`${label} registers every pattern category it uses`, () => {
    const functions = read(path.join(dir, 'functions.php'))
    const registered = [
      ...functions.matchAll(/register_block_pattern_category\(\s*'([^']+)'/g),
    ].map((m) => m[1])
    for (const { file, headers } of patternHeaders(dir)) {
      for (const slug of (headers.Categories ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)) {
        const known = CORE_PATTERN_CATEGORIES.includes(slug) || registered.includes(slug)
        expect(known, `${file} uses the unregistered category ${slug}`).toBe(true)
      }
    }
  })

  it(`${label} offers the page patterns as new-page starters`, () => {
    const headers = patternHeaders(dir)
    for (const name of ['page-home', 'page-about', 'page-pricing']) {
      const found = headers.find((h) => h.file === path.join('patterns', `${name}.php`))
      expect(found, `${name}.php exists`).toBeDefined()
      expect(found?.headers['Block Types'], `${name} Block Types`).toBe('core/post-content')
      expect(found?.headers['Post Types'], `${name} Post Types`).toBe('page')
    }
  })

  it(`${label} templates and parts only embed patterns the editor can resolve there`, () => {
    const headers = patternHeaders(dir)
    const byPostType = (slug: string) =>
      headers.find((h) => h.headers.Slug === slug)?.headers['Post Types']
    for (const [folder, postType] of [
      ['templates', 'wp_template'],
      ['parts', 'wp_template_part'],
    ]) {
      const root = path.join(dir, folder)
      for (const name of fs.readdirSync(root).filter((f) => f.endsWith('.html'))) {
        const html = read(path.join(root, name))
        for (const m of html.matchAll(/<!-- wp:pattern \{"slug":"([^"]+)"/g)) {
          const types = byPostType(m[1])
          if (types === undefined) continue
          const allowed = types.split(',').map((t) => t.trim())
          expect(
            allowed,
            `${folder}/${name} embeds ${m[1]}, whose Post Types (${types}) exclude ${postType}`
          ).toContain(postType)
        }
      }
    }
  })
})

describe('packaging', () => {
  it('release zip and deploy ship styles/', () => {
    const release = read(path.join(repoRoot, '.github', 'workflows', 'release-theme.yml'))
    // The release zip is built by `stratawp bundle`, which includes styles/.
    expect(release).toContain('bundle --no-build --zip')
    expect(shouldBundle('styles/dark.json')).toBe(true)
    const deploy = read(path.join(repoRoot, 'packages', 'cli', 'src', 'utils', 'deploy-config.ts'))
    expect(deploy).toContain("'styles/**'")
  })
})

describe.each(THEME_DIRS)('$label header logo', ({ label, dir }) => {
  it(`${label} header patterns show the site logo beside the title`, () => {
    const source = read(path.join(dir, 'patterns', 'header-default.php'))
    expect(hasLogoBesideTitle(source)).toBe(true)
    expect(source).toContain('<!-- wp:site-logo {"width":48} /-->')
  })
})

describe.each(THEME_DIRS)('$label locks', ({ label, dir }) => {
  it(`${label} templates lock the header, footer, title and content`, () => {
    const templates = path.join(dir, 'templates')
    for (const file of fs.readdirSync(templates).filter((f) => f.endsWith('.html'))) {
      expect(unlockedTemplateBlocks(read(path.join(templates, file))), file).toEqual([])
    }
  })

  it(`${label} copy sections are content-only`, () => {
    for (const name of CONTENT_ONLY_PATTERNS) {
      const slugs = [name, ...(DARK_FULL_COPIES.includes(name) ? [`${name}-dark`] : [])]
      for (const slug of slugs) {
        const markup = markupOf(read(path.join(dir, 'patterns', `${slug}.php`)))
        expect(firstBlockAttributes(markup).templateLock, slug).toBe('contentOnly')
      }
    }
  })
})

describe.each(THEME_DIRS)('$label front page and archive titles', ({ label, dir }) => {
  // The front-page template's main is constrained, so a page's content needs
  // align full or its own wide and full blocks stay at the content width.
  it(`${label} front page lets the page's content span the full width`, () => {
    const source = read(path.join(dir, 'patterns', 'front-page.php'))
    const content = [...source.matchAll(/<!-- wp:post-content (\{.*?\}) \/-->/g)]
    expect(content.length).toBeGreaterThan(0)
    for (const match of content) expect(JSON.parse(match[1] as string).align).toBe('full')
  })

  // Checkboxes and radios that a plugin restyles (appearance: none, as on the
  // WooCommerce checkout) take padding, so the text-field padding makes them
  // 42px wide. A native checkbox ignores padding, which hides this on core forms.
  it(`${label} form checkboxes and radios do not take the text-field padding`, () => {
    const scss = read(path.join(dir, 'src', 'scss', '_base.scss'))
    const rule = scss.match(
      /:where\(form\) :where\(input\[type="checkbox"\][^)]*input\[type="radio"\]\) \{([^}]*)\}/
    )
    expect(rule, 'the checkbox and radio rule').not.toBeNull()
    expect(rule![1]).toMatch(/padding:\s*0;/)
    expect(scss.indexOf(rule![0])).toBeGreaterThan(
      scss.indexOf(':where(form) :where(input, select, textarea) {')
    )
  })

  // Without showPrefix false the shop reads "Archives: Shop".
  it(`${label} archive titles have no "Archives:" prefix`, () => {
    for (const file of blockMarkupFiles(dir)) {
      for (const match of read(file).matchAll(/<!-- wp:query-title (\{.*?\}) \/-->/g)) {
        const attrs = JSON.parse(match[1] as string)
        if (attrs.type === 'archive') expect(attrs.showPrefix, file).toBe(false)
      }
    }
  })
})
