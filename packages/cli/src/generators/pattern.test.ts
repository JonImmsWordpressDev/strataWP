import { describe, it, expect } from 'vitest'
import { generatePattern } from './pattern'

/** Every HTML comment in the markup, delimiters included. */
function comments(markup: string): string[] {
  return markup.match(/<!--[\s\S]*?-->/g) ?? []
}

/** The header lines between `/**` and `*\/`, without the leading ` * `. */
function header(content: string): string[] {
  const block = /\/\*\*\n([\s\S]*?)\n \*\//.exec(content)?.[1] ?? ''
  return block.split('\n').map((line) => line.replace(/^ \* /, ''))
}

/** Walks the block delimiters, failing on an unclosed or mismatched block. */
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

describe('generatePattern', () => {
  const result = generatePattern({ name: 'Call to Action', textDomain: 'my-theme' })
  const content = result.files[0].content

  it('writes patterns/<slug>.php', () => {
    expect(result.files.map((f) => f.path)).toEqual(['patterns/call-to-action.php'])
  })

  it('opens with a pattern header namespaced by the text domain', () => {
    expect(content.startsWith('<?php\n/**\n')).toBe(true)
    expect(header(content)).toEqual([
      'Title: Call To Action',
      'Slug: my-theme/call-to-action',
      'Categories: featured',
    ])
    expect(content).toContain('\n */\n?>\n')
  })

  it('is native block markup with balanced delimiters and no raw HTML block', () => {
    expect(topLevelBlocks(content)).toEqual(['group'])
    expect(content).not.toContain('wp:html')
    for (const comment of comments(content)) expect(comment).toMatch(/^<!-- \/?wp:/)
  })

  it('translates every visible string with esc_html_e() in the text domain', () => {
    const calls = content.match(/<\?php esc_html_e\( '[^']*', '[^']*' \); \?>/g) ?? []
    expect(calls).toHaveLength(3)
    for (const call of calls) expect(call).toContain(", 'my-theme' );")
    const text = content
      .replace(/<\?php[\s\S]*?\?>/g, '')
      .replace(/<[^>]+>/g, '')
      .trim()
    expect(text).toBe('')
  })

  it('marks sections with PHP comments, which never reach the markup', () => {
    expect(content).toContain('<?php // Intro. ?>')
    expect(content).toContain('<?php // Actions. ?>')
  })

  it('writes the optional headers', () => {
    const custom = generatePattern({
      name: 'single-footer',
      textDomain: 'my_theme',
      categories: ['footer', 'call-to-action'],
      blockTypes: ['core/post-content', 'core/template-part'],
      inserter: false,
    }).files[0].content
    expect(header(custom)).toEqual([
      'Title: Single Footer',
      'Slug: my_theme/single-footer',
      'Categories: footer, call-to-action',
      'Block Types: core/post-content, core/template-part',
      'Inserter: no',
    ])
  })

  it('keeps the base letter of accented letters in the file name, slug and title', () => {
    const accented = generatePattern({ name: 'Über uns', textDomain: 'my-theme' })
    expect(accented.files[0].path).toBe('patterns/uber-uns.php')
    expect(header(accented.files[0].content).slice(0, 2)).toEqual([
      'Title: Uber Uns',
      'Slug: my-theme/uber-uns',
    ])
  })

  it('returns messages for the CLI layer', () => {
    expect(result.messages).toContain('Pattern: patterns/call-to-action.php')
    expect(result.messages).toContain(
      'Next: Use in templates with <!-- wp:pattern {"slug":"my-theme/call-to-action"} /-->'
    )
  })

  it.each([
    [{ name: '***', textDomain: 'my-theme' }, 'letters or numbers'],
    [{ name: 'Hero', textDomain: "it's" }, 'Text domain'],
    [{ name: 'Hero', textDomain: 'my-theme', categories: ['Bad Category'] }, 'Category'],
    [{ name: 'Hero', textDomain: 'my-theme', blockTypes: ['post-content'] }, 'Block type'],
    [{ name: 'Hero', textDomain: 'my-theme', blockTypes: ["core/x', 'y"] }, 'Block type'],
  ])('rejects invalid input %#', (options, message) => {
    expect(() => generatePattern(options)).toThrow(message)
  })
})
