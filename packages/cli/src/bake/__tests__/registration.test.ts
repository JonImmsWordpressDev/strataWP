import { describe, expect, it } from 'vitest'
import { isHierarchySlug, partArea } from '../registration'

describe('isHierarchySlug', () => {
  it.each([
    'single-product',
    'page-about',
    '404',
    'taxonomy-product_cat',
    'index',
    'front-page',
    'privacy-policy',
  ])('is true for %s', (slug) => expect(isHierarchySlug(slug)).toBe(true))
  it.each(['landing', 'blank', 'singles', 'pages'])('is false for %s', (slug) =>
    expect(isHierarchySlug(slug)).toBe(false)
  )
})

describe('partArea', () => {
  it('passes header and footer through', () => {
    expect(partArea('header')).toBe('header')
    expect(partArea('footer')).toBe('footer')
  })
  it('maps everything else to uncategorized', () => {
    expect(partArea('sidebar')).toBe('uncategorized')
    expect(partArea(null)).toBe('uncategorized')
  })
})
