import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { generatePart, partAreaForType, registerTemplatePart } from './part'
import type { PartType } from './part'

const TEMPLATES_DIR = join(__dirname, '../../templates')

const TYPES: PartType[] = ['header', 'footer', 'sidebar', 'content', 'custom']

const THEME_JSON = `{
  "$schema": "https://schemas.wp.org/trunk/theme.json",
  "version": 3,
  "templateParts": [
    {
      "area": "header",
      "name": "header",
      "title": "Header"
    }
  ]
}
`

/** Every HTML comment in the markup, delimiters included. */
function comments(markup: string): string[] {
  return markup.match(/<!--[\s\S]*?-->/g) ?? []
}

/**
 * Walks the block delimiters and returns the top-level block names, failing
 * on an unclosed or mismatched block.
 */
function topLevelBlocks(markup: string): string[] {
  const stack: string[] = []
  const top: string[] = []
  for (const comment of comments(markup)) {
    const match = comment.match(
      /^<!-- (\/)?wp:([a-z][a-z0-9-]*(?:\/[a-z][a-z0-9-]*)?)\s[\s\S]*?(\/)?-->$/
    )
    if (!match) throw new Error(`Not a block delimiter: ${comment}`)
    const [, closer, name, selfClosing] = match
    if (closer) {
      expect(stack.pop()).toBe(name)
    } else {
      if (stack.length === 0) top.push(name)
      if (!selfClosing) stack.push(name)
    }
  }
  expect(stack).toEqual([])
  return top
}

describe('generatePart', () => {
  it('a header part adds no level 1 heading, which belongs to the page', () => {
    const header = generatePart({ name: 'Header', type: 'header' }).files[0].content
    expect(header).toContain('<!-- wp:site-title {"level":0} /-->')
  })

  it('writes parts/<slug>.html', () => {
    const result = generatePart({ name: 'Main Header', type: 'header' })
    expect(result.files).toHaveLength(1)
    expect(result.files[0].path).toBe('parts/main-header.html')
  })

  describe.each(TYPES)('%s part', (type) => {
    const content = generatePart({ name: 'Part', type }).files[0].content

    it('is native block markup with balanced delimiters', () => {
      expect(topLevelBlocks(content).length).toBeGreaterThan(0)
    })

    it('has no bare HTML comments, raw HTML blocks or classic PHP', () => {
      for (const comment of comments(content)) {
        expect(comment).toMatch(/^<!-- \/?wp:/)
      }
      expect(content).not.toContain('wp:html')
      expect(content).not.toContain('<?php')
      expect(content).not.toContain('wp_nav_menu')
      expect(content).not.toContain('theme_location')
    })

    it('uses no preset slugs a theme might not define', () => {
      expect(content).not.toMatch(/var:preset|has-[a-z0-9-]+-(color|background-color|font-size)/)
    })
  })

  it('uses the core site blocks for headers and footers', () => {
    const header = generatePart({ name: 'Header', type: 'header' }).files[0].content
    expect(header).toContain('<!-- wp:site-logo /-->')
    expect(header).toContain('<!-- wp:site-title {"level":0} /-->')
    expect(header).toContain('<!-- wp:navigation /-->')

    const footer = generatePart({ name: 'Footer', type: 'footer' }).files[0].content
    expect(footer).toContain('wp:site-title')
    expect(footer).toContain('wp:navigation')
    expect(footer).not.toContain('wp:post-date')
  })

  it('returns messages for the CLI layer', () => {
    const result = generatePart({ name: 'Footer', type: 'footer' })
    expect(result.messages).toContain('Part: parts/footer.html')
    expect(result.messages).toContain('Area: footer')
  })

  it('does not throw for valid inputs (pure)', () => {
    expect(() => generatePart({ name: 'Safe', type: 'custom' })).not.toThrow()
  })

  describe('theme.json registration', () => {
    it('returns an updated theme.json when one is given', () => {
      const result = generatePart({ name: 'Site Footer', type: 'footer', themeJson: THEME_JSON })
      expect(result.files.map((f) => f.path)).toEqual(['parts/site-footer.html', 'theme.json'])

      const json = JSON.parse(result.files[1].content)
      expect(json.templateParts).toEqual([
        { area: 'header', name: 'header', title: 'Header' },
        { name: 'site-footer', title: 'Site Footer', area: 'footer' },
      ])
      expect(json.version).toBe(3)
    })

    it('says how to register the part when there is no theme.json', () => {
      const result = generatePart({ name: 'Sidebar', type: 'sidebar' })
      expect(result.files).toHaveLength(1)
      expect(result.messages.some((m) => m.includes('templateParts'))).toBe(true)
    })

    it.each([
      ['header', 'header'],
      ['footer', 'footer'],
      ['sidebar', 'uncategorized'],
      ['content', 'uncategorized'],
      ['custom', 'uncategorized'],
    ] as const)('maps type %s to area %s', (type, area) => {
      expect(partAreaForType(type)).toBe(area)
      const json = JSON.parse(
        generatePart({ name: 'Part', type, themeJson: THEME_JSON }).files[1].content
      )
      expect(json.templateParts.at(-1)).toEqual({ name: 'part', title: 'Part', area })
    })

    it('titles a slug-style name', () => {
      const json = JSON.parse(
        generatePart({ name: 'main-header', type: 'header', themeJson: THEME_JSON }).files[1]
          .content
      )
      expect(json.templateParts.at(-1).title).toBe('Main Header')
    })
  })
})

describe('registerTemplatePart', () => {
  const entry = { name: 'sidebar', title: 'Sidebar', area: 'uncategorized' as const }

  it('creates templateParts when theme.json has none', () => {
    const out = registerTemplatePart('{\n  "version": 3\n}\n', entry)
    expect(JSON.parse(out)).toEqual({ version: 3, templateParts: [entry] })
  })

  it('replaces an entry with the same name instead of duplicating it', () => {
    const out = registerTemplatePart(THEME_JSON, { ...entry, name: 'header', area: 'header' })
    const parts = JSON.parse(out).templateParts
    expect(parts).toHaveLength(1)
    expect(parts[0]).toEqual({ name: 'header', title: 'Sidebar', area: 'header' })
  })

  it('appends to an existing list without touching the rest of the file', () => {
    const input = `{
  "version": 3,
  "settings": { "appearanceTools": true },
  "templateParts": [
    { "area": "header", "name": "header", "title": "Header" }
  ],
  "styles": { "color": { "text": "#111" } }
}
`
    const out = registerTemplatePart(input, entry)
    const start = input.indexOf('[')
    const end = input.indexOf(']') + 1
    expect(out.slice(0, start)).toBe(input.slice(0, start))
    expect(out.endsWith(input.slice(end))).toBe(true)
    expect(JSON.parse(out).templateParts).toEqual([
      { area: 'header', name: 'header', title: 'Header' },
      entry,
    ])
  })

  it('adds templateParts as the last key and keeps the rest of the file', () => {
    const input = '{\n  "version": 3,\n  "settings": { "appearanceTools": true }\n}\n'
    const out = registerTemplatePart(input, entry)
    expect(out).toBe(
      '{\n  "version": 3,\n  "settings": { "appearanceTools": true },\n  "templateParts": [\n' +
        '    {\n      "area": "uncategorized",\n      "name": "sidebar",\n      "title": "Sidebar"\n' +
        '    }\n  ]\n}\n'
    )
  })

  it('uses tab indentation and keeps a missing trailing newline', () => {
    const out = registerTemplatePart('{\n\t"version": 3\n}', entry)
    const registered = { area: entry.area, name: entry.name, title: entry.title }
    expect(out).toBe(JSON.stringify({ version: 3, templateParts: [registered] }, null, '\t'))
  })

  it('handles braces and keys inside strings', () => {
    const input = '{\n  "title": "a } \\" templateParts: [",\n  "version": 3\n}\n'
    const out = registerTemplatePart(input, entry)
    expect(JSON.parse(out)).toEqual({
      title: 'a } " templateParts: [',
      version: 3,
      templateParts: [entry],
    })
  })

  it.each(['basic-theme', 'advanced-theme', 'store-theme'])(
    'only rewrites templateParts in the bundled %s theme.json',
    (theme) => {
      const input = readFileSync(join(TEMPLATES_DIR, theme, 'theme.json'), 'utf8')
      const header = { area: 'header' as const, name: 'header', title: 'Header' }
      expect(registerTemplatePart(input, header)).toBe(input)

      const out = registerTemplatePart(input, entry)
      const parsed = JSON.parse(out)
      expect(parsed.templateParts.at(-1)).toEqual(entry)
      delete parsed.templateParts
      const original = JSON.parse(input)
      delete original.templateParts
      expect(parsed).toEqual(original)
    }
  )

  it('throws a clear error for invalid JSON', () => {
    expect(() => registerTemplatePart('{ nope', entry)).toThrow(/theme\.json is not valid JSON/)
    expect(() => registerTemplatePart('[]', entry)).toThrow(/JSON object/)
  })
})
