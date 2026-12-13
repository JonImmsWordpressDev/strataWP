import { describe, expect, it } from 'vitest'
import { scanReferences, scanStyleReferences } from '../references'

const home = 'https://example.com'

describe('scanReferences', () => {
  it('flags a navigation menu ref as fixable', () => {
    const content =
      '<!-- wp:group -->\n<!-- wp:navigation {"ref":6,"overlayMenu":"mobile"} /-->\n<!-- /wp:group -->'
    expect(scanReferences(content, home)).toEqual([
      { kind: 'menu', line: 2, detail: 'menu 6', fixable: true },
    ])
  })

  it('reports an image once, not again as an uploads URL', () => {
    const content = [
      '<!-- wp:image {"id":42,"sizeSlug":"large"} -->',
      '<figure class="wp-block-image"><img src="https://example.com/wp-content/uploads/2026/01/a.jpg" alt=""/></figure>',
      '<!-- /wp:image -->',
    ].join('\n')
    expect(scanReferences(content, home)).toEqual([
      { kind: 'image', line: 1, detail: 'image 42', fixable: false },
    ])
  })

  it('flags an uploads URL with no image block', () => {
    const content = '<p><img src="https://example.com/wp-content/uploads/2026/01/a.jpg"></p>'
    const refs = scanReferences(content, home)
    expect(refs).toHaveLength(1)
    expect(refs[0]).toMatchObject({ kind: 'uploads-url', line: 1, fixable: false })
  })

  it('flags the template-part theme attribute', () => {
    const content = '<!-- wp:template-part {"slug":"header","theme":"demo"} /-->'
    expect(scanReferences(content, home)).toEqual([
      { kind: 'part-theme-attr', line: 1, detail: 'theme demo', fixable: true },
    ])
  })

  it('flags own-domain URLs', () => {
    const content =
      '<p><a href="https://example.com/about/">About</a> <a href="https://other.test/">x</a></p>'
    expect(scanReferences(content, 'https://example.com/')).toEqual([
      { kind: 'site-url', line: 1, detail: 'https://example.com/about/', fixable: true },
    ])
  })

  it('does not match a host that merely starts with the home URL', () => {
    expect(scanReferences('<a href="https://example.company/x">x</a>', home)).toEqual([])
  })

  it('flags synced patterns', () => {
    expect(scanReferences('<!-- wp:block {"ref":17} /-->', home)).toEqual([
      { kind: 'synced-pattern', line: 1, detail: 'pattern 17', fixable: false },
    ])
  })

  it('flags numeric refs on other blocks, including namespaced names', () => {
    const content =
      '<!-- wp:woocommerce/product-collection {"id":9} -->\n<!-- /wp:woocommerce/product-collection -->'
    expect(scanReferences(content, home)).toEqual([
      { kind: 'numeric-ref', line: 1, detail: 'id 9', fixable: false },
    ])
  })

  it('skips malformed JSON without throwing but still scans URLs', () => {
    const content = '<!-- wp:foo {"ref":6,} /--> <a href="https://example.com/x">x</a>'
    expect(() => scanReferences(content, home)).not.toThrow()
    expect(scanReferences(content, home)).toEqual([
      { kind: 'site-url', line: 1, detail: 'https://example.com/x', fixable: true },
    ])
  })

  it('scans the raw comment for URLs when its JSON is malformed', () => {
    const content = '<!-- wp:foo {"url":"https://example.com/p/",} /-->'
    expect(scanReferences(content, home)).toEqual([
      { kind: 'site-url', line: 1, detail: 'https://example.com/p/', fixable: true },
    ])
  })

  it('reports URLs that live only in block attributes', () => {
    const content =
      '<!-- wp:navigation-link {"id":12,"url":"https:\\/\\/example.com\\/about\\/"} /-->'
    expect(scanReferences(content, home)).toEqual([
      { kind: 'numeric-ref', line: 1, detail: 'id 12', fixable: false },
      { kind: 'site-url', line: 1, detail: 'https://example.com/about/', fixable: true },
    ])
  })

  it('finds URLs nested in attribute objects and arrays', () => {
    const content = '<!-- wp:foo {"a":{"b":["https://example.com/wp-content/uploads/x.png"]}} /-->'
    expect(scanReferences(content, home)).toMatchObject([{ kind: 'uploads-url', line: 1 }])
  })

  it('flags an uploads URL again after the image block closes', () => {
    const content = [
      '<!-- wp:image {"id":42} -->',
      '<figure><img src="https://example.com/wp-content/uploads/a.jpg"/></figure>',
      '<!-- /wp:image -->',
      '<p><img src="https://example.com/wp-content/uploads/b.jpg"/></p>',
    ].join('\n')
    expect(scanReferences(content, home)).toMatchObject([
      { kind: 'image', line: 1 },
      { kind: 'uploads-url', line: 4 },
    ])
  })

  it('dedupes an image on a single line', () => {
    const content =
      '<!-- wp:image {"id":3} --><figure><img src="https://example.com/wp-content/uploads/a.jpg"/></figure><!-- /wp:image -->'
    expect(scanReferences(content, home)).toEqual([
      { kind: 'image', line: 1, detail: 'image 3', fixable: false },
    ])
  })

  it('keeps an uploads URL inside a cover inner block', () => {
    const content = [
      '<!-- wp:cover {"id":5,"url":"https://example.com/wp-content/uploads/bg.jpg"} -->',
      '<div class="wp-block-cover"><img src="https://example.com/wp-content/uploads/bg.jpg"/>',
      '<!-- wp:paragraph -->',
      '<p><a href="https://example.com/wp-content/uploads/x.pdf">PDF</a></p>',
      '<!-- /wp:paragraph --></div>',
      '<!-- /wp:cover -->',
    ].join('\n')
    expect(scanReferences(content, home)).toMatchObject([
      { kind: 'image', line: 1, detail: 'image 5' },
      { kind: 'uploads-url', line: 4, detail: 'https://example.com/wp-content/uploads/x.pdf' },
    ])
  })

  it('treats a media-text mediaId as the image id', () => {
    const content = [
      '<!-- wp:media-text {"mediaId":8,"mediaType":"image"} -->',
      '<figure><img src="https://example.com/wp-content/uploads/m.jpg"/></figure>',
      '<!-- /wp:media-text -->',
    ].join('\n')
    expect(scanReferences(content, home)).toEqual([
      { kind: 'image', line: 1, detail: 'image 8', fixable: false },
    ])
  })

  it.each(['file', 'video', 'audio'])('reports a %s attachment once as numeric-ref', (name) => {
    const content = [
      `<!-- wp:${name} {"id":77} -->`,
      '<a href="https://example.com/wp-content/uploads/f.bin">f</a>',
      `<!-- /wp:${name} -->`,
    ].join('\n')
    expect(scanReferences(content, home)).toEqual([
      { kind: 'numeric-ref', line: 1, detail: 'id 77', fixable: false },
    ])
  })

  it('matches own-site URLs by host case and scheme, not by lookalikes', () => {
    const urls = ['http://example.com/x', 'https://EXAMPLE.com/q', 'https://example.com:443/z']
    for (const url of urls) {
      expect(scanReferences(`<a href="${url}">x</a>`, home)).toMatchObject([{ kind: 'site-url' }])
    }
    for (const url of [
      'https://example.com.evil.net/x',
      'https://example.community/x',
      'https://example.com@evil.net/x',
    ]) {
      expect(scanReferences(`<a href="${url}">x</a>`, home)).toEqual([])
    }
  })

  it('accepts ? and # right after the host', () => {
    expect(scanReferences('<a href="https://example.com?a=1">x</a>', home)).toHaveLength(1)
    expect(scanReferences('<a href="https://example.com#top">x</a>', home)).toHaveLength(1)
  })

  it('stops URLs at encoded entities', () => {
    const content =
      '<p data-x="&quot;https://example.com/a&quot;">x</p> https://example.com/b&#038;c'
    expect(scanReferences(content, home).map((r) => r.detail)).toEqual([
      'https://example.com/a',
      'https://example.com/b',
    ])
  })

  it('flags a root-relative uploads path inside an image block without an id', () => {
    const content = [
      '<!-- wp:image {"sizeSlug":"thumbnail"} -->',
      '<figure class="wp-block-image size-thumbnail"><img src="/wp-content/uploads/2025/07/example-logo.png" alt=""/></figure>',
      '<!-- /wp:image -->',
    ].join('\n')
    expect(scanReferences(content, home)).toEqual([
      {
        kind: 'uploads-url',
        line: 2,
        detail: '/wp-content/uploads/2025/07/example-logo.png',
        fixable: false,
      },
    ])
  })

  it('reports a root-relative uploads path in an id image only as the image', () => {
    const content = [
      '<!-- wp:image {"id":42} -->',
      '<figure><img src="/wp-content/uploads/a.jpg"/></figure>',
      '<!-- /wp:image -->',
    ].join('\n')
    expect(scanReferences(content, home)).toEqual([
      { kind: 'image', line: 1, detail: 'image 42', fixable: false },
    ])
  })

  it('flags a root-relative uploads path in an attribute value', () => {
    const content = '<!-- wp:foo {"src":"\\/wp-content\\/uploads\\/a.png"} /-->'
    expect(scanReferences(content, home)).toMatchObject([
      { kind: 'uploads-url', detail: '/wp-content/uploads/a.png' },
    ])
  })

  it('handles protocol-relative URLs', () => {
    expect(
      scanReferences('<img src="//example.com/wp-content/uploads/a.jpg">', home)
    ).toMatchObject([{ kind: 'uploads-url', detail: '//example.com/wp-content/uploads/a.jpg' }])
    expect(scanReferences('<a href="//example.com/about/">x</a>', home)).toEqual([
      { kind: 'site-url', line: 1, detail: '//example.com/about/', fixable: true },
    ])
    expect(scanReferences('<a href="//example.com.evil.net/about/">x</a>', home)).toEqual([])
  })

  it('matches an upper-case scheme', () => {
    expect(scanReferences('<a href="HTTPS://EXAMPLE.COM/y">x</a>', home)).toEqual([
      { kind: 'site-url', line: 1, detail: 'HTTPS://EXAMPLE.COM/y', fixable: true },
    ])
  })

  it('ignores other root-relative paths', () => {
    expect(scanReferences('<a href="/about/">x</a>', home)).toEqual([])
  })

  it('returns an empty list for clean content', () => {
    expect(
      scanReferences('<!-- wp:paragraph -->\n<p>Hello</p>\n<!-- /wp:paragraph -->', home)
    ).toEqual([])
  })
})

describe('scanStyleReferences', () => {
  const user = {
    settings: {
      typography: {
        fontFamilies: {
          custom: [{ slug: 'x', fontFace: [{ src: ['https://fonts.example.com/x.woff2'] }] }],
        },
      },
    },
    styles: {
      background: {
        backgroundImage: { url: 'https://example.com/wp-content/uploads/2026/01/bg.jpg', id: 7 },
      },
      css: '@import url("https://cdn.example.net/extra.css"); .a { background: url(https://example.com/img/a.png) }',
      blocks: { 'core/group': { css: 'background: url(/wp-content/uploads/b.png)' } },
    },
  }

  it('flags uploads, own-site and remote URLs, never font sources', () => {
    const text = JSON.stringify(user, null, 2)
    const refs = scanStyleReferences(user, home, text)
    expect(refs.map((r) => [r.kind, r.detail, r.fixable])).toEqual([
      ['uploads-url', 'https://example.com/wp-content/uploads/2026/01/bg.jpg', false],
      ['remote-url', 'https://cdn.example.net/extra.css', false],
      ['site-url', 'https://example.com/img/a.png', false],
      ['uploads-url', '/wp-content/uploads/b.png', false],
    ])
    const lines = text.split('\n')
    for (const r of refs) expect(lines[r.line - 1]).toContain(r.detail)
  })

  it('finds lines for escaped slashes and falls back to line 1', () => {
    const value = { styles: { css: 'url(https://cdn.example.net/a.png)' } }
    const escaped = '{\n"styles":\n{"css":"url(https:\\/\\/cdn.example.net\\/a.png)"}}'
    expect(scanStyleReferences(value, home, escaped)[0].line).toBe(3)
    expect(scanStyleReferences(value, home, '')[0].line).toBe(1)
  })

  it('is empty without URLs', () => {
    expect(scanStyleReferences({ styles: { color: { text: '#000' } } }, home, '')).toEqual([])
  })
})
