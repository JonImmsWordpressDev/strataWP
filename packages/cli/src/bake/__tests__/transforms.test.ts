import { describe, expect, it } from 'vitest'
import { makePortable, type TransformContext } from '../transforms'

const menu6 = [
  '<!-- wp:navigation-link {"label":"About","type":"page","id":21,"url":"https://example.com/about/","kind":"post-type"} /-->',
  '<!-- wp:navigation-link {"label":"Blog","id":22,"url":"https://example.com/blog/?a=1#top","kind":"custom"} /-->',
].join('\n')

const ctx = (): TransformContext => ({
  homeUrl: 'https://example.com',
  navigation: new Map([[6, { content: menu6 }]]),
})

describe('makePortable', () => {
  it('inlines a menu into a self-closing navigation block', () => {
    const r = makePortable('<!-- wp:navigation {"ref":6,"overlayMenu":"mobile"} /-->', ctx())
    expect(r.content).toBe(
      [
        '<!-- wp:navigation {"overlayMenu":"mobile"} -->',
        '<!-- wp:navigation-link {"label":"About","type":"page","url":"/about/","kind":"post-type"} /-->',
        '<!-- wp:navigation-link {"label":"Blog","url":"/blog/?a=1#top","kind":"custom"} /-->',
        '<!-- /wp:navigation -->',
      ].join('\n')
    )
    expect(r.inlinedMenus).toEqual([6])
    expect(r.flags).toEqual([])
  })

  it('replaces existing inner blocks and drops an empty attribute object', () => {
    const r = makePortable(
      'a\n<!-- wp:navigation {"ref":6} -->\n<!-- wp:page-list /-->\n<!-- /wp:navigation -->\nb',
      ctx()
    )
    expect(r.content.startsWith('a\n<!-- wp:navigation -->\n<!-- wp:navigation-link')).toBe(true)
    expect(r.content.endsWith('<!-- /wp:navigation -->\nb')).toBe(true)
    expect(r.content).not.toContain('page-list')
  })

  it('leaves a missing menu alone and flags it', () => {
    const src = '<!-- wp:navigation {"ref":12} /-->'
    const r = makePortable(src, ctx())
    expect(r.content).toBe(src)
    expect(r.inlinedMenus).toEqual([])
    expect(r.flags).toEqual([
      { kind: 'menu', line: 1, detail: 'menu 12 not found on the site', fixable: false },
    ])
  })

  it('leaves a navigation block with a nested navigation opener and flags it', () => {
    const src =
      '<!-- wp:navigation {"ref":6} -->\n<!-- wp:navigation {"ref":6} /-->\n<!-- /wp:navigation -->'
    const r = makePortable(src, ctx())
    expect(r.flags.some((f) => f.kind === 'menu' && /nested/.test(f.detail))).toBe(true)
    expect(r.content).toContain('"ref":6')
  })

  it('drops the template-part theme attribute', () => {
    const r = makePortable(
      '<!-- wp:template-part {"slug":"header","theme":"demo","tagName":"header"} /-->',
      ctx()
    )
    expect(r.content).toBe('<!-- wp:template-part {"slug":"header","tagName":"header"} /-->')
  })

  it('makes own-site URLs root-relative and keeps own uploads absolute (flagged)', () => {
    const r = makePortable(
      [
        '<a href="https://example.com/contact/">x</a>',
        '<a href="https://example.com">home</a>',
        '<a href="https://example.com.evil.net/x">other</a>',
        '<img src="https://example.com/wp-content/uploads/a.jpg">',
      ].join('\n'),
      ctx()
    )
    expect(r.content).toContain('<a href="/contact/">')
    expect(r.content).toContain('<a href="/">home</a>')
    expect(r.content).toContain('https://example.com.evil.net/x')
    expect(r.content).toContain('src="https://example.com/wp-content/uploads/a.jpg"')
    expect(r.flags.map((f) => f.kind)).toEqual(['uploads-url'])
  })

  it('rewrites URLs in attribute strings, re-serializing only that block', () => {
    const r = makePortable(
      '<!-- wp:button {"url":"https:\\/\\/example.com\\/a\\/"} /-->\n<!-- wp:group {"x":"<&>"} -->',
      ctx()
    )
    expect(r.content).toBe('<!-- wp:button {"url":"/a/"} /-->\n<!-- wp:group {"x":"<&>"} -->')
  })

  it('returns content with nothing to change identical', () => {
    const src = '<!-- wp:paragraph {"a":"<"} -->\n<p>Hi</p>\n<!-- /wp:paragraph -->'
    expect(makePortable(src, ctx()).content).toBe(src)
  })

  it('ignores "ref":6 in paragraph text', () => {
    const src = '<!-- wp:paragraph -->\n<p>use {"ref":6} here</p>\n<!-- /wp:paragraph -->'
    const r = makePortable(src, ctx())
    expect(r.content).toBe(src)
    expect(r.inlinedMenus).toEqual([])
  })
})
