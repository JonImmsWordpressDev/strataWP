import { describe, it, expect } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import {
  THEME_DIRS,
  splitTopLevel,
  stripComments,
  topLevelRules,
  whereGroups,
} from './test-utils/scss'

/**
 * Every theme loads one `_base.scss` on the front end (through `main.scss`)
 * and in the editor canvas (through `editor.scss`, which core registers with
 * `add_editor_style`). Its selectors sit inside `:where()`, so `theme.json`
 * and an admin's Global Styles always win, in the canvas too, where
 * `add_editor_style` prefixes them with `.editor-styles-wrapper`.
 */

const read = (file: string) => fs.readFileSync(file, 'utf8')

/** The comma-separated entries of every `:where()` list in a selector. */
const whereEntries = (selector: string) => whereGroups(selector).flatMap(splitTopLevel)

/** `fontSize` → `font-size`. */
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

/**
 * The CSS properties a `theme.json` block style sets. A trailing `*` means
 * any property with that prefix (`padding*` covers `padding-top`).
 */
function themeJsonProps(style: Record<string, Record<string, unknown>> | undefined): string[] {
  if (!style) return []
  const props: string[] = []
  for (const key of Object.keys(style.typography ?? {})) props.push(kebab(key))
  if (style.spacing?.padding) props.push('padding*')
  if (style.spacing?.margin) props.push('margin*')
  if (style.border) props.push('border*')
  if (style.color?.background) props.push('background-color', 'background')
  if (style.color?.text) props.push('color')
  return props
}

const declares = (props: string[], themeProps: string[]) =>
  props.filter((prop) =>
    themeProps.some((themeProp) =>
      themeProp.endsWith('*') ? prop.startsWith(themeProp.slice(0, -1)) : prop === themeProp
    )
  )

describe('topLevelRules', () => {
  it('reads selectors, declared properties and @media rules, ignoring comments', () => {
    const rules = topLevelRules(`
      @use 'variables';
      // a, b { color: red; }
      /* c { color: red; } */
      :where(a, b),
      :where(c)::before {
        color: red;
        background: url('x{y}.png');
        &:hover { padding: 0; }
      }
      @media (max-width: 600px) {
        :where(pre:not(.x, .y)) { overflow-x: auto; }
      }
    `)
    expect(rules.map((rule) => rule.selectors)).toEqual([
      [':where(a, b)', ':where(c)::before'],
      [':where(pre:not(.x, .y))'],
    ])
    expect(rules[0].props).toEqual(['color', 'background'])
    expect(rules[1].props).toEqual(['overflow-x'])
  })

  it('finds every :where() group', () => {
    expect(whereGroups(':where(form) :where(input, textarea)::placeholder')).toEqual([
      'form',
      'input, textarea',
    ])
  })
})

describe.each(THEME_DIRS)('$label', ({ label, dir }) => {
  const scss = path.join(dir, 'src', 'scss')
  const basePath = path.join(scss, '_base.scss')
  const baseRules = () => {
    expect(fs.existsSync(basePath), `${label}/src/scss/_base.scss exists`).toBe(true)
    const rules = topLevelRules(read(basePath))
    expect(rules.length).toBeGreaterThan(0)
    return rules
  }
  const baseSelectors = () => baseRules().flatMap((rule) => rule.selectors)

  it(`${label} loads the shared base on the front end and in the canvas`, () => {
    const editorTs = read(path.join(dir, 'src', 'js', 'editor.ts'))
    expect(editorTs).toMatch(/import\s+['"]\.\.\/scss\/editor\.scss['"]/)
    expect(editorTs).not.toContain('css/editor.css')

    const editorScss = path.join(scss, 'editor.scss')
    expect(fs.existsSync(editorScss)).toBe(true)
    expect(stripComments(read(editorScss)).trim()).toBe("@use 'base';")

    expect(stripComments(read(path.join(scss, 'main.scss')))).toMatch(/@(use|import)\s+'base'/)

    expect(fs.existsSync(path.join(dir, 'src', 'css', 'editor.css'))).toBe(false)
    expect(fs.existsSync(path.join(scss, '_forms.scss'))).toBe(false)
  })

  it(`${label} base selectors are wrapped in :where()`, () => {
    for (const selector of baseSelectors()) {
      expect(selector, selector).toMatch(/^:where\(.+\)(::[a-z-]+)?$/)
    }
  })

  it(`${label} base keeps pseudo-elements outside :where()`, () => {
    for (const selector of baseSelectors()) {
      for (const group of whereGroups(selector)) {
        expect(group, selector).not.toContain('::')
      }
    }
  })

  it(`${label} base scopes form controls to forms`, () => {
    for (const selector of baseSelectors()) {
      if (whereEntries(selector).some((entry) => /^(input|select|textarea)\b/.test(entry))) {
        expect(selector.startsWith(':where(form) '), selector).toBe(true)
      }
    }
  })

  it(`${label} base uses only WordPress custom properties`, () => {
    baseRules()
    const names = [...stripComments(read(basePath)).matchAll(/var\(\s*--([\w-]+)/g)].map(
      (match) => match[1]
    )
    expect(names.length).toBeGreaterThan(0)
    for (const name of names) {
      expect(name.startsWith('wp--'), `--${name}`).toBe(true)
    }
  })

  it(`${label} base leaves page-level, heading and classic selectors alone`, () => {
    for (const selector of baseSelectors()) {
      expect(selector, selector).not.toMatch(/(^|[^\w-])(body|html|h[1-6])(?![\w-])/)
      for (const forbidden of [
        ':root',
        '.main-navigation',
        '.menu',
        '.entry-title',
        '.entry-meta',
        '.entry-thumbnail',
      ]) {
        expect(selector, selector).not.toContain(forbidden)
      }
      expect(selector, selector).not.toMatch(/\.site(?![\w-])/)
    }
  })

  it(`${label} base keeps the pre look off the blocks theme.json styles`, () => {
    const blocks = fs.readJsonSync(path.join(dir, 'theme.json')).styles?.blocks ?? {}
    const codeProps = themeJsonProps(blocks['core/code'])
    const preformattedProps = themeJsonProps(blocks['core/preformatted'])
    expect(codeProps.length).toBeGreaterThan(0)
    expect(preformattedProps.length).toBeGreaterThan(0)

    const rules = baseRules()
    for (const rule of rules) {
      const entries = rule.selectors.flatMap(whereEntries)
      const where = rule.selectors.join(', ')
      if (entries.includes('pre') || entries.includes('.wp-block-code')) {
        expect(declares(rule.props, codeProps), where).toEqual([])
      }
      if (entries.includes('.wp-block-preformatted')) {
        expect(declares(rule.props, preformattedProps), where).toEqual([])
      }
    }

    const preRule = rules.find((rule) =>
      rule.selectors
        .flatMap(whereEntries)
        .includes('pre:not(.wp-block-code, .wp-block-preformatted)')
    )
    expect(preRule, 'a :where(pre:not(.wp-block-code, .wp-block-preformatted)) rule').toBeDefined()
    expect(preRule?.props).toContain('overflow-x')
  })

  // The link underline is 1px. The rule needs 0,1,1 to beat the
  // `text-decoration` shorthand (theme.json `elements.link` at 0,1,0, or a
  // front-end `a` rule), which resets the thickness to `auto`. A zero-
  // specificity `_base` rule can't, so it lives in theme.json `styles.css`,
  // which loads on the front end and, prefixed, in the canvas.
  it(`${label} keeps link underlines at 1px through theme.json, not the base`, () => {
    const css = fs.readJsonSync(path.join(dir, 'theme.json')).styles?.css
    expect(typeof css, 'theme.json styles.css').toBe('string')
    const linkRule = topLevelRules(css).find((rule) => rule.selectors.includes(':root a'))
    expect(linkRule, 'a :root a rule in styles.css').toBeDefined()
    expect(linkRule?.body.replace(/\s+/g, '')).toContain('text-decoration-thickness:1px')

    for (const rule of baseRules()) {
      expect(rule.props, rule.selectors.join(', ')).not.toContain('text-decoration-thickness')
    }
  })
})

/**
 * Header and footer chrome (background, padding, border) lives on a group
 * block in each part, and hover effects and the sticky header live in plain
 * per-block CSS (`assets/css/blocks/core/<block>.css`), which core loads with
 * `wp_enqueue_block_style` in the canvas and on the front end. The theme
 * SCSS, which loads on the front end only, keeps the classic selectors.
 */

const CORE_CSS_NAMES = ['template-part', 'navigation', 'button', 'social-links']

const BORDER = { color: 'var:preset|color|neutral', width: '1px', style: 'solid' }

type Chrome = {
  backgroundColor: string
  padding: { top: string; right: string; bottom: string; left: string }
  border?: { side: 'top' | 'bottom' }
}

/** The chrome each part's group carries. The basic theme keeps its own look. */
function chromeFor(theme: string): Record<'header' | 'footer', Chrome> {
  const footerPadding = { top: '3rem', right: '2rem', bottom: '3rem', left: '2rem' }
  if (theme === 'basic-theme') {
    return {
      header: {
        backgroundColor: 'base',
        padding: { top: '0', right: '0', bottom: '0', left: '0' },
      },
      footer: { backgroundColor: 'neutral', padding: footerPadding },
    }
  }
  return {
    header: {
      backgroundColor: 'base',
      padding: { top: '1.5rem', right: '2rem', bottom: '1.5rem', left: '2rem' },
      border: { side: 'bottom' },
    },
    footer: { backgroundColor: 'neutral', padding: footerPadding, border: { side: 'top' } },
  }
}

/** The inline style WordPress saves for a chrome group (border first, then padding). */
function savedStyle({ padding, border }: Chrome): string {
  const declarations: string[] = []
  if (border) {
    declarations.push(
      `border-${border.side}-color:var(--wp--preset--color--neutral)`,
      `border-${border.side}-style:solid`,
      `border-${border.side}-width:1px`
    )
  }
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    declarations.push(`padding-${side}:${padding[side]}`)
  }
  return declarations.join(';')
}

/** The block attributes these tests read. */
interface BlockAttrs {
  slug?: string
  className?: string
  backgroundColor?: string
  layout?: { type?: string }
  style?: { spacing?: { padding?: unknown }; border?: unknown }
}

/** The JSON attributes of every `<!-- wp:<block> {…} -->` comment, in order. */
function blockAttrs(markup: string, block: string): BlockAttrs[] {
  const pattern = new RegExp(`<!--\\s+wp:${block}\\s+(\\{.*?\\})\\s+/?-->`, 'g')
  return [...markup.matchAll(pattern)].map((match) => JSON.parse(match[1]))
}

describe.each(THEME_DIRS)('$label chrome and block CSS', ({ label, theme, dir }) => {
  const ns = `strata-${theme.replace(/-theme$/, '')}`
  const coreCssDir = path.join(dir, 'assets', 'css', 'blocks', 'core')
  const isBasic = theme === 'basic-theme'

  it(`${label} header and footer parts carry their chrome on a group block`, () => {
    const chrome = chromeFor(theme)
    for (const part of ['header', 'footer'] as const) {
      const markup = read(path.join(dir, 'parts', `${part}.html`))
      const [attrs] = blockAttrs(markup, 'group')
      expect(attrs, `${part}.html has a wp:group`).toBeDefined()
      const expected = chrome[part]

      expect(attrs.backgroundColor, `${part} backgroundColor`).toBe(expected.backgroundColor)
      expect(attrs.layout?.type, `${part} layout`).toBe('default')
      expect(attrs.style?.spacing?.padding, `${part} padding`).toEqual(expected.padding)
      if (expected.border) {
        expect(attrs.style?.border, `${part} border`).toEqual({ [expected.border.side]: BORDER })
      } else {
        expect(attrs.style?.border, `${part} border`).toBeUndefined()
      }

      // The saved HTML matches the attributes, so the block stays valid.
      const open = markup.indexOf('<!-- wp:group')
      const close = markup.lastIndexOf('<!-- /wp:group -->')
      expect(close, `${part}.html closes its group`).toBeGreaterThan(open)
      const inner = markup.slice(open, close)
      const div = /<div class="([^"]*)" style="([^"]*)">/.exec(inner)
      expect(div, `${part} group div`).not.toBeNull()
      expect(div?.[1].split(/\s+/).sort()).toEqual(
        [
          'wp-block-group',
          `has-${expected.backgroundColor}-background-color`,
          'has-background',
        ].sort()
      )
      expect(div?.[2]).toBe(savedStyle(expected))

      expect(inner).toContain(`<!-- wp:pattern {"slug":"${ns}/${part}-default"} /-->`)
    }
  })

  it(`${label} SCSS no longer styles block markup or the part wrappers`, () => {
    for (const partial of ['_utilities']) {
      const file = path.join(dir, 'src', 'scss', `${partial}.scss`)
      expect(fs.existsSync(file), `${partial}.scss exists`).toBe(true)
      for (const rule of topLevelRules(read(file))) {
        for (const selector of rule.selectors) {
          for (const forbidden of ['.wp-block-', '.site-header', '.site-footer']) {
            expect(selector, `${partial}.scss: ${selector}`).not.toContain(forbidden)
          }
        }
      }
    }
  })

  it(`${label} keeps the classic selectors block markup renders`, () => {
    const scssDir = path.join(dir, 'src', 'scss')
    const content = read(path.join(scssDir, '_content.scss'))
    expect(content).toContain('.entry-header')
    expect(content).toContain('.entry-content')
    expect(read(path.join(scssDir, '_reset.scss'))).toContain('.skip-link')

    for (const file of fs.readdirSync(scssDir).filter((name) => name.endsWith('.scss'))) {
      const css = stripComments(read(path.join(scssDir, file)))
      for (const gone of [
        '.site-main',
        '.main-navigation',
        '.menu-toggle',
        '.site-info',
        '.site-branding',
      ]) {
        expect(css.includes(gone), `${file} contains ${gone}`).toBe(false)
      }
    }
  })

  it(`${label} every template uses the site-header and site-footer part classes`, () => {
    const templates = fs
      .readdirSync(path.join(dir, 'templates'))
      .filter((name) => name.endsWith('.html'))
    expect(templates.length).toBeGreaterThan(0)
    for (const name of templates) {
      const parts = blockAttrs(read(path.join(dir, 'templates', name)), 'template-part')
      for (const attrs of parts) {
        if (attrs.slug === 'header' || attrs.slug === 'footer') {
          expect(attrs.className, `${name}: ${attrs.slug}`).toBe(`site-${attrs.slug}`)
        }
      }
    }
  })

  it(`${label} core block CSS is plain CSS with palette colours`, () => {
    const expected = isBasic
      ? ['template-part', 'navigation']
      : ['template-part', 'navigation', 'button', 'social-links']
    for (const name of expected) {
      expect(fs.existsSync(path.join(coreCssDir, `${name}.css`)), `${name}.css exists`).toBe(true)
    }

    for (const file of fs.readdirSync(coreCssDir)) {
      expect(
        CORE_CSS_NAMES.map((name) => `${name}.css`),
        file
      ).toContain(file)
      const css = read(path.join(coreCssDir, file))
      for (const token of ['&', '$', '@use', '@import', '//']) {
        expect(css.includes(token), `${file} contains ${token}`).toBe(false)
      }
      expect(css, file).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i)
    }
  })

  // backdrop-filter on the header itself makes it the containing block for the
  // navigation overlay (position: fixed), which then cannot cover the screen.
  it.skipIf(isBasic)(`${label} sticky header keeps its backdrop blur, on a pseudo-element`, () => {
    const rules = topLevelRules(read(path.join(coreCssDir, 'template-part.css')))
    const blurred = rules.filter((rule) => rule.body.includes('backdrop-filter'))
    expect(blurred).toHaveLength(1)
    expect(blurred[0]?.selectors).toEqual(['.wp-block-template-part.site-header::before'])
    expect(blurred[0]?.body).toContain('backdrop-filter: blur(10px)')
  })

  it(`${label} navigation CSS holds only what theme.json cannot express`, () => {
    const file = path.join(coreCssDir, 'navigation.css')
    if (!fs.existsSync(file)) return
    const allowed = [':not(', '.has-background', ':hover', ':focus', '::after']
    for (const rule of topLevelRules(read(file))) {
      if (!rule.props.some((prop) => prop === 'color' || prop.startsWith('text-decoration'))) {
        continue
      }
      for (const selector of rule.selectors) {
        expect(
          allowed.some((token) => selector.includes(token)),
          `navigation.css: ${selector} sets a link colour or decoration theme.json can express`
        ).toBe(true)
      }
    }
  })

  it(`${label} submenus drop core's 1px submenu border`, () => {
    // Core's navigation style.css gives this same 0,3,0 selector
    // `border: 1px solid rgba(0,0,0,0.15)`; the theme rule loads after it and
    // must keep removing it, or every submenu gains a border.
    const submenu =
      '.wp-block-navigation:not(.has-background) .wp-block-navigation__submenu-container'
    const rule = topLevelRules(read(path.join(coreCssDir, 'navigation.css'))).find((r) =>
      r.selectors.includes(submenu)
    )
    expect(rule, `${submenu} rule`).toBeDefined()
    expect(rule?.body).toMatch(/(^|[;\s])border:\s*none\s*;/)
  })

  it.skipIf(isBasic)(
    `${label} social icon hover colour outranks core's currentColor anchor rule`,
    () => {
      // Core sets `color: currentColor` on the anchor at 0,5,0, so a colour on
      // `a:hover` never applies. The hover colour goes on the list item (0,3,0)
      // and reaches the anchor and its SVG through currentColor.
      const rules = topLevelRules(read(path.join(coreCssDir, 'social-links.css')))
      const hover = rules.find((r) =>
        r.selectors.includes('.wp-block-social-links .wp-social-link:hover')
      )
      expect(hover?.body).toMatch(/color:\s*var\(--wp--preset--color--primary\)/)
      for (const rule of rules) {
        if (rule.selectors.some((s) => /\ba:hover\b/.test(s))) {
          expect(rule.props, rule.selectors.join(', ')).not.toContain('color')
        }
      }
    }
  )
})

describe.each(THEME_DIRS.filter(({ theme }) => theme !== 'basic-theme'))(
  '$label font variables',
  ({ label, dir }) => {
    // Ruling 6: the `--font-*` tokens alias the Fonts component's presets, so
    // an enabled pairing reaches the SCSS that reads them. With Fonts off the
    // presets do not exist and the system font fallback keeps today's look.
    it(`${label} font variables defer to the Fonts presets`, () => {
      const scss = stripComments(read(path.join(dir, 'src', 'scss', '_variables.scss')))
      const value = (name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(scss)?.[1].trim()

      expect(value('font-heading')).toBe(
        'var(--wp--preset--font-family--stratawp-heading, var(--wp--preset--font-family--system-font))'
      )
      expect(value('font-body')).toBe(
        'var(--wp--preset--font-family--stratawp-body, var(--wp--preset--font-family--system-font))'
      )
    })
  }
)
