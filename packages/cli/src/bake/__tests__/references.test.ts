import { describe, expect, it } from 'vitest'
import { scanReferences } from '../references'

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
    const content = '<!-- wp:navigation {"ref":6, --> <a href="https://example.com/x">x</a>'
    expect(scanReferences(content, home)).toEqual([
      { kind: 'site-url', line: 1, detail: 'https://example.com/x', fixable: true },
    ])
  })

  it('returns an empty list for clean content', () => {
    expect(
      scanReferences('<!-- wp:paragraph -->\n<p>Hello</p>\n<!-- /wp:paragraph -->', home)
    ).toEqual([])
  })
})
