import { describe, it, expect } from 'vitest'
import { generateTemplate } from './template'

const TYPES = ['page', 'single', 'archive', '404', 'home', 'search', 'custom'] as const

describe('generateTemplate', () => {
  it('returns a single file at the correct path', () => {
    const result = generateTemplate({ name: 'About Us', type: 'page' })
    expect(result.files).toHaveLength(1)
    expect(result.files[0].path).toBe('templates/about-us.html')
  })

  it('slug is kebab-case', () => {
    const result = generateTemplate({ name: 'Privacy Policy', type: 'page' })
    expect(result.files[0].path).toBe('templates/privacy-policy.html')
  })

  // WordPress builds these names from the post type or taxonomy key exactly as
  // registered, so `case_study` must keep its underscore.
  it.each([
    ['single-case_study', 'single-case_study'],
    ['Single case_study', 'single-case_study'],
    ['archive-case_study', 'archive-case_study'],
    ['taxonomy-portfolio_category', 'taxonomy-portfolio_category'],
    ['taxonomy-team_department-web design', 'taxonomy-team_department-web-design'],
  ])('keeps the underscores of a post type or taxonomy: %s', (name, slug) => {
    const themeJson = '{ "version": 3 }'
    const result = generateTemplate({ name, type: 'single', themeJson })
    expect(result.files.map((f) => f.path)).toEqual([`templates/${slug}.html`])
  })

  it.each([
    ['long_read', 'long-read'],
    ['page-about_us', 'page-about-us'],
    ['my single-case_study', 'my-single-case-study'],
  ])('turns underscores into hyphens in other names: %s', (name, slug) => {
    expect(generateTemplate({ name, type: 'page' }).files[0].path).toBe(`templates/${slug}.html`)
  })

  // A `theme` attribute pins the part to one folder name: rename the theme's
  // folder and WordPress prints "Template part has been deleted or is unavailable".
  it('template parts carry no theme attribute', () => {
    for (const type of TYPES) {
      const content = generateTemplate({ name: 'Any', type }).files[0].content
      expect(content, type).not.toContain('"theme"')
      expect(content, type).toContain('wp:template-part {"slug":"header"')
      expect(content, type).toContain('wp:template-part {"slug":"footer"')
    }
  })

  it('every type has exactly one level 1 heading', () => {
    for (const type of TYPES) {
      const content = generateTemplate({ name: 'Any', type }).files[0].content
      const h1 = content.match(/"level":1[,}]|<!-- wp:query-title /g) ?? []
      expect(h1, type).toHaveLength(1)
    }
  })

  it('the main element is the skip link target', () => {
    for (const type of TYPES) {
      const content = generateTemplate({ name: 'Any', type }).files[0].content
      expect(content, type).toContain('id="wp--skip-link--target"')
    }
  })

  it('has no HTML comments other than block delimiters', () => {
    for (const type of TYPES) {
      const content = generateTemplate({ name: 'Any', type }).files[0].content
      expect(content.replace(/<!-- \/?wp:.*?-->/gs, ''), type).not.toContain('<!--')
    }
  })

  describe('theme.json', () => {
    const themeJson =
      '{\n  "version": 3,\n  "customTemplates": [\n    { "name": "blank", "title": "Blank", "postTypes": ["page"] }\n  ]\n}\n'

    it('registers a template editors can choose', () => {
      const result = generateTemplate({ name: 'landing page', type: 'page', themeJson })
      const file = result.files.find((f) => f.path === 'theme.json')
      expect(JSON.parse(file!.content).customTemplates).toEqual([
        { name: 'blank', title: 'Blank', postTypes: ['page'] },
        { name: 'landing-page', title: 'Landing Page', postTypes: ['page'] },
      ])
    })

    it('offers a single template to posts and a custom one to both', () => {
      const postTypes = (type: 'single' | 'custom') => {
        const result = generateTemplate({ name: 'Long read', type, themeJson })
        const json = JSON.parse(result.files.find((f) => f.path === 'theme.json')!.content)
        return json.customTemplates.at(-1).postTypes
      }
      expect(postTypes('single')).toEqual(['post'])
      expect(postTypes('custom')).toEqual(['page', 'post'])
    })

    it('leaves theme.json alone for names WordPress picks by itself', () => {
      for (const [name, type] of [
        ['page-about', 'page'],
        ['front-page', 'page'],
        ['single-book', 'single'],
        ['category-news', 'archive'],
        ['404', '404'],
        ['search', 'search'],
        ['home', 'home'],
        ['Events', 'archive'],
      ] as const) {
        const result = generateTemplate({ name, type, themeJson })
        expect(
          result.files.map((f) => f.path),
          name
        ).toEqual([`templates/${name.toLowerCase()}.html`])
      }
    })

    it('says what to add when there is no theme.json', () => {
      const result = generateTemplate({ name: 'Landing', type: 'page' })
      expect(result.files).toHaveLength(1)
      expect(result.messages.join('\n')).toContain('customTemplates')
    })
  })

  it('returns messages for the CLI layer', () => {
    const result = generateTemplate({ name: 'Services', type: 'page' })
    expect(Array.isArray(result.messages)).toBe(true)
    expect(result.messages.length).toBeGreaterThan(0)
  })

  it('custom type produces content with template-part header reference', () => {
    const result = generateTemplate({ name: 'Custom', type: 'custom' })
    expect(result.files[0].content).toContain('wp:template-part')
  })

  it('does not throw for valid inputs (pure)', () => {
    expect(() => generateTemplate({ name: 'Safe', type: 'page' })).not.toThrow()
  })
})
