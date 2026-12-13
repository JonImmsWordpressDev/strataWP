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

  it('flags own-site URLs left in a comment with malformed JSON', () => {
    const src = '<!-- wp:button {"url":"https://example.com/a/" BROKEN} /-->'
    const r = makePortable(src, ctx())
    expect(r.content).toBe(src)
    expect(r.flags).toEqual([
      { kind: 'site-url', line: 1, detail: 'https://example.com/a/', fixable: false },
    ])
  })

  it('leaves everything inside a skipped navigation block alone', () => {
    const src =
      '<!-- wp:navigation {"ref":6} -->\n<!-- wp:navigation {"ref":6} /-->\n<!-- /wp:navigation -->'
    const r = makePortable(src, ctx())
    expect(r.content).toBe(src)
    expect(r.inlinedMenus).toEqual([])
  })

  it('reports every flag line against the input', () => {
    const src = [
      '<!-- wp:paragraph -->',
      '<!-- wp:navigation {"ref":12} /-->',
      '<img src="https://example.com/wp-content/uploads/a.jpg">',
    ].join('\n')
    const r = makePortable(src, ctx())
    expect(r.flags.map((f) => [f.kind, f.line])).toEqual([
      ['uploads-url', 3],
      ['menu', 2],
    ])
  })

  it('maps lines after an inlined menu back to the input', () => {
    const src = [
      '<!-- wp:navigation {"ref":6} /-->',
      '<!-- wp:html -->',
      '<img src="https://example.com/wp-content/uploads/a.jpg">',
    ].join('\n')
    const r = makePortable(src, ctx())
    expect(r.flags.map((f) => f.line)).toEqual([3])
  })

  it('leaves an empty menu unchanged and flags it', () => {
    const src = '<!-- wp:navigation {"ref":7} /-->'
    const c = ctx()
    c.navigation.set(7, { content: '  \n' })
    const r = makePortable(src, c)
    expect(r.content).toBe(src)
    expect(r.inlinedMenus).toEqual([])
    expect(r.flags).toEqual([
      { kind: 'menu', line: 1, detail: 'menu 7 is empty on the site', fixable: false },
    ])
  })

  it('rewrites URLs only in href, src and srcset, not visible text', () => {
    const r = makePortable(
      '<p>See https://example.com/about <a href="https://example.com/about">x</a> <img srcset="https://example.com/a.png 1x, https://example.com/b.png 2x" src=\'https://example.com/a.png\'></p>',
      ctx()
    )
    expect(r.content).toBe(
      '<p>See https://example.com/about <a href="/about">x</a> <img srcset="/a.png 1x, /b.png 2x" src=\'/a.png\'></p>'
    )
  })

  it('keeps a subdirectory home path', () => {
    const c = { ...ctx(), homeUrl: 'https://example.com/blog' }
    const r = makePortable(
      '<a href="https://example.com/blog/about/">a</a><a href="https://example.com/blog">b</a><a href="https://example.com/blog?x=1">c</a><a href="https://example.com/other/">d</a>',
      c
    )
    expect(r.content).toBe(
      '<a href="/blog/about/">a</a><a href="/blog/">b</a><a href="/blog/?x=1">c</a><a href="https://example.com/other/">d</a>'
    )
  })

  it('rewrites http and upper-case scheme URLs against an https home', () => {
    const r = makePortable(
      '<a href="http://example.com/x/">a</a><a href="HTTPS://EXAMPLE.COM/y">b</a>',
      ctx()
    )
    expect(r.content).toBe('<a href="/x/">a</a><a href="/y">b</a>')
  })

  describe('keeps each block valid: attribute JSON and its own HTML agree', () => {
    const KEPT = '(left absolute so the block stays valid)'
    const noAbsolute = (content: string) => expect(content).not.toContain('https://example.com/')

    it('cover with parallax: the url attribute and the style background both become relative', () => {
      const src = [
        '<!-- wp:cover {"url":"https://example.com/assets/bg.jpg","hasParallax":true,"dimRatio":50} -->',
        '<div class="wp-block-cover has-parallax"><span aria-hidden="true" class="wp-block-cover__background has-background-dim"></span><div role="img" class="wp-block-cover__image-background has-parallax" style="background-position:50% 50%;background-image:url(https://example.com/assets/bg.jpg)"></div><div class="wp-block-cover__inner-container"><!-- wp:paragraph --><p>Hi</p><!-- /wp:paragraph --></div></div>',
        '<!-- /wp:cover -->',
      ].join('\n')
      const r = makePortable(src, ctx())
      expect(r.content).toBe(src.replaceAll('https://example.com/assets/', '/assets/'))
      expect(r.content).toContain('{"url":"/assets/bg.jpg"')
      expect(r.content).toContain('background-image:url(/assets/bg.jpg)')
      noAbsolute(r.content)
      expect(r.flags).toEqual([])
    })

    it('cover repeated: a quoted url() in the style becomes relative too', () => {
      const src = [
        '<!-- wp:cover {"url":"https://example.com/assets/tile.png","isRepeated":true} -->',
        '<div class="wp-block-cover is-repeated"><div role="img" class="wp-block-cover__image-background is-repeated" style=\'background-position:50% 50%;background-image:url("https://example.com/assets/tile.png")\'></div><div class="wp-block-cover__inner-container"></div></div>',
        '<!-- /wp:cover -->',
      ].join('\n')
      const r = makePortable(src, ctx())
      expect(r.content).toBe(src.replaceAll('https://example.com/assets/', '/assets/'))
      noAbsolute(r.content)
    })

    it('media-text with imageFill: the figure style and the img src both become relative', () => {
      const src = [
        '<!-- wp:media-text {"mediaType":"image","imageFill":true} -->',
        '<div class="wp-block-media-text is-stacked-on-mobile is-image-fill"><figure class="wp-block-media-text__media" style="background-image:url(https://example.com/assets/m.jpg);background-position:50% 50%"><img src="https://example.com/assets/m.jpg" alt=""/></figure><div class="wp-block-media-text__content"></div></div>',
        '<!-- /wp:media-text -->',
      ].join('\n')
      const r = makePortable(src, ctx())
      expect(r.content).toBe(src.replaceAll('https://example.com/assets/', '/assets/'))
      noAbsolute(r.content)
    })

    it('embed: never relativised, both copies stay absolute and are flagged', () => {
      const src = [
        '<!-- wp:embed {"url":"https://example.com/video/","type":"rich","providerNameSlug":"example"} -->',
        '<figure class="wp-block-embed is-type-rich is-provider-example"><div class="wp-block-embed__wrapper">',
        'https://example.com/video/',
        '</div><figcaption><a href="https://example.com/video/">Watch</a></figcaption></figure>',
        '<!-- /wp:embed -->',
      ].join('\n')
      const r = makePortable(src, ctx())
      expect(r.content).toBe(src)
      expect(r.flags.map((f) => [f.kind, f.line, f.detail])).toEqual([
        ['site-url', 1, `https://example.com/video/ ${KEPT}`],
        ['site-url', 3, `https://example.com/video/ ${KEPT}`],
        ['site-url', 4, `https://example.com/video/ ${KEPT}`],
      ])
      expect(r.flags.every((f) => !f.fixable)).toBe(true)
    })

    it('reverts a block whose attribute URL also appears elsewhere in its own HTML, and flags why', () => {
      const src = [
        '<!-- wp:example/card {"link":"https://example.com/x/"} -->',
        '<div class="card" data-link="https://example.com/x/"><a href="https://example.com/x/">More</a></div>',
        '<!-- /wp:example/card -->',
      ].join('\n')
      const r = makePortable(src, ctx())
      expect(r.content).toBe(src)
      expect(r.flags.map((f) => [f.line, f.detail])).toEqual([
        [1, `https://example.com/x/ ${KEPT}`],
        [2, `https://example.com/x/ ${KEPT}`],
        [2, `https://example.com/x/ ${KEPT}`],
      ])
    })

    it('ignores nested blocks when checking a block’s own HTML', () => {
      const src = [
        '<!-- wp:group {"link":"https://example.com/x/"} -->',
        '<div class="wp-block-group"><!-- wp:paragraph --><p>https://example.com/x/</p><!-- /wp:paragraph --></div>',
        '<!-- /wp:group -->',
      ].join('\n')
      const r = makePortable(src, ctx())
      expect(r.content).toBe(src.replace('{"link":"https://example.com/x/"}', '{"link":"/x/"}'))
      expect(r.flags.map((f) => [f.line, f.detail])).toEqual([[2, 'https://example.com/x/']])
    })
  })

  describe('code blocks', () => {
    it('leaves links inside wp:code, wp:preformatted and wp:html content unchanged', () => {
      const src = [
        '<!-- wp:code -->',
        '<pre class="wp-block-code"><code>&lt;a href="https://example.com/x/"&gt;</code></pre>',
        '<!-- /wp:code -->',
        '<!-- wp:preformatted -->',
        '<pre class="wp-block-preformatted"><a href="https://example.com/y/">y</a></pre>',
        '<!-- /wp:preformatted -->',
        '<!-- wp:html -->',
        '<a href="https://example.com/z/">z</a>',
        '<!-- /wp:html -->',
      ].join('\n')
      const r = makePortable(src, ctx())
      expect(r.content).toBe(src)
      expect(r.flags.map((f) => [f.kind, f.line])).toEqual([
        ['site-url', 2],
        ['site-url', 5],
        ['site-url', 8],
      ])
    })

    it('still rewrites their attribute JSON', () => {
      const src =
        '<!-- wp:code {"metadata":{"name":"https://example.com/n/"}} -->\n<pre class="wp-block-code"><code>x</code></pre>\n<!-- /wp:code -->'
      const r = makePortable(src, ctx())
      expect(r.content).toBe(src.replace('https://example.com/n/', '/n/'))
    })
  })
})
