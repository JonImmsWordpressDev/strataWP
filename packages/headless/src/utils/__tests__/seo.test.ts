import { describe, expect, it } from 'vitest'
import { decodeEntities, extractExcerpt, generatePageSEO, generatePostSEO } from '../seo.js'
import type { WPPage, WPPost } from '../../types/wordpress.js'

describe('extractExcerpt', () => {
  it('decodes wptexturize numeric entities', () => {
    expect(extractExcerpt('Jon&#8217;s &#8220;Guide&#8221; &#8211; Part 1', 70)).toBe(
      'Jon’s “Guide” – Part 1'
    )
  })

  it('decodes &hellip; and the [&hellip;] excerpt suffix', () => {
    expect(extractExcerpt('<p>It&#8217;s a short intro &hellip; more [&hellip;]</p>\n', 160)).toBe(
      'It’s a short intro … more […]'
    )
  })

  it('decodes an escaped entity only once', () => {
    expect(extractExcerpt('<p>Use &amp;lt;div&amp;gt; tags</p>', 160)).toBe('Use &lt;div&gt; tags')
  })

  it('still decodes the basic entities', () => {
    expect(extractExcerpt('a &amp; b &lt;c&gt; &quot;d&quot; &#039;e&#039;&nbsp;f')).toBe(
      'a & b <c> "d" \'e\' f'
    )
  })
})

describe('decodeEntities', () => {
  it('decodes hex entities and leaves unknown or invalid ones alone', () => {
    expect(decodeEntities('&#x2019; &bogus; &#0; &#99999999;')).toBe('’ &bogus; &#0; &#99999999;')
  })
})

describe('generatePostSEO / generatePageSEO', () => {
  const rendered = { rendered: 'Jon&#8217;s &#8220;Guide&#8221;' }
  const excerpt = { rendered: '<p>Intro [&hellip;]</p>' }

  it('decodes the post title in every title field', () => {
    const post = {
      title: rendered,
      excerpt,
      slug: 'guide',
      status: 'publish',
      date: '',
      modified: '',
    } as unknown as WPPost
    const seo = generatePostSEO(post, 'https://example.com', 'Example')
    expect(seo.title).toBe('Jon’s “Guide”')
    expect(seo.openGraph?.title).toBe(seo.title)
    expect(seo.twitter?.title).toBe(seo.title)
    expect(seo.description).toBe('Intro […]')
  })

  it('decodes the page title', () => {
    const page = { title: rendered, excerpt, slug: 'guide', status: 'publish' } as unknown as WPPage
    expect(generatePageSEO(page, 'https://example.com', 'Example').title).toBe('Jon’s “Guide”')
  })
})
