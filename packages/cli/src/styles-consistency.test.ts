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
      for (const forbidden of [':root', '.site', '.main-navigation', '.menu']) {
        expect(selector, selector).not.toContain(forbidden)
      }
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
