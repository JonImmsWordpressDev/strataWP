import { afterEach, describe, expect, it } from 'vitest'
import { collectInvalidBlocks, collectStyles } from '../collect'
import { PARITY_ELEMENTS } from '../elements'

const run = (scope: string[]) =>
  collectStyles({ scope, side: 'front', elements: [...PARITY_ELEMENTS] })

afterEach(() => {
  document.body.innerHTML = ''
  delete (window as unknown as { wp?: unknown }).wp
})

const fakeStore = (blocks: Record<string, { name: string; isValid: boolean }>) => {
  ;(window as unknown as { wp: unknown }).wp = {
    data: {
      select: () => ({
        getClientIdsWithDescendants: () => Object.keys(blocks),
        getBlock: (id: string) => blocks[id],
      }),
    },
  }
}

describe('collectStyles', () => {
  it('reads computed styles from the first matching scope', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content"><p style="color: rgb(1, 2, 3)">x</p></div>'
    const snapshot = run(['.wp-block-post-content', 'main', 'body'])
    expect(snapshot.p?.color).toBe('rgb(1, 2, 3)')
  })

  it('returns null for an element missing from the scope', () => {
    document.body.innerHTML = '<div class="wp-block-post-content"><p>x</p></div>'
    expect(run(['.wp-block-post-content']).h1).toBeNull()
  })

  it('uses the scope itself for the root element', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content" style="color: rgb(9, 8, 7)"><p>x</p></div>'
    expect(run(['.wp-block-post-content']).root?.color).toBe('rgb(9, 8, 7)')
  })

  it('falls back to the next scope selector', () => {
    document.body.innerHTML = '<main><p style="color: rgb(4, 5, 6)">x</p></main>'
    expect(run(['.wp-block-post-content', 'main', 'body']).p?.color).toBe('rgb(4, 5, 6)')
  })

  it('is serialisable', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content"><p style="color: rgb(1, 2, 3)">x</p></div>'
    const input = {
      scope: ['.wp-block-post-content'],
      side: 'front' as const,
      elements: [...PARITY_ELEMENTS],
    }
    const rebuilt = new Function('return (' + collectStyles.toString() + ')')()
    expect(rebuilt(input)).toEqual(collectStyles(input))
  })
})

describe('collectInvalidBlocks', () => {
  it('lists invalid blocks, including nested ones', () => {
    fakeStore({
      a: { name: 'core/group', isValid: true },
      b: { name: 'core/cover', isValid: false },
      c: { name: 'core/paragraph', isValid: false },
    })
    expect(collectInvalidBlocks()).toEqual(['core/cover', 'core/paragraph'])
  })

  it('returns [] without a block editor store', () => {
    expect(collectInvalidBlocks()).toEqual([])
  })

  it('collectInvalidBlocks is serialisable', () => {
    fakeStore({ b: { name: 'core/cover', isValid: false } })
    const rebuilt = new Function('return (' + collectInvalidBlocks.toString() + ')')()
    expect(rebuilt()).toEqual(collectInvalidBlocks())
  })
})

describe('collectStyles with social links', () => {
  it('skips the social link anchor when reading the a element', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content">' +
      '<ul class="wp-block-social-links"><li class="wp-block-social-link" style="color: rgb(5, 5, 5)">' +
      '<a class="wp-block-social-link-anchor" href="#" style="color: rgb(1, 1, 1)">s</a></li></ul>' +
      '<p><a href="#" style="color: rgb(2, 2, 2)">x</a></p></div>'
    const snapshot = run(['.wp-block-post-content'])
    expect(snapshot.a?.color).toBe('rgb(2, 2, 2)')
    expect(snapshot['social-link']?.color).toBe('rgb(5, 5, 5)')
  })
})

describe('collectStyles visibility', () => {
  it('skips a first match hidden with display: none', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content">' +
      '<p style="display: none; color: rgb(1, 1, 1)">hidden</p>' +
      '<p style="color: rgb(2, 2, 2)">shown</p></div>'
    expect(run(['.wp-block-post-content']).p?.color).toBe('rgb(2, 2, 2)')
  })

  it('skips a first match inside a display: none ancestor', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content">' +
      '<div style="display: none"><h2 style="color: rgb(1, 1, 1)">hidden</h2></div>' +
      '<h2 style="color: rgb(3, 3, 3)">shown</h2></div>'
    expect(run(['.wp-block-post-content']).h2?.color).toBe('rgb(3, 3, 3)')
  })

  it('skips a first match hidden with visibility: hidden', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content">' +
      '<h3 style="visibility: hidden; color: rgb(1, 1, 1)">hidden</h3>' +
      '<h3 style="color: rgb(4, 4, 4)">shown</h3></div>'
    expect(run(['.wp-block-post-content']).h3?.color).toBe('rgb(4, 4, 4)')
  })

  it('returns null when every match is hidden', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content"><h1 style="display: none">hidden</h1></div>'
    expect(run(['.wp-block-post-content']).h1).toBeNull()
  })

  it('stays serialisable with a hidden first match', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content">' +
      '<p style="display: none; color: rgb(1, 1, 1)">hidden</p>' +
      '<p style="color: rgb(2, 2, 2)">shown</p></div>'
    const input = {
      scope: ['.wp-block-post-content'],
      side: 'front' as const,
      elements: [...PARITY_ELEMENTS],
    }
    const rebuilt = new Function('return (' + collectStyles.toString() + ')')()
    expect(rebuilt(input).p?.color).toBe('rgb(2, 2, 2)')
  })
})
