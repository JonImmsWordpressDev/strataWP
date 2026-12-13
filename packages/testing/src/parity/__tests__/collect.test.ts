import { afterEach, describe, expect, it, vi } from 'vitest'
import { collectInvalidBlocks, collectStyles, waitForAnimations } from '../collect'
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

  it('skips a first match with opacity: 0', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content">' +
      '<p style="opacity: 0; color: rgb(1, 1, 1)">transparent</p>' +
      '<p style="color: rgb(2, 2, 2)">shown</p></div>'
    expect(run(['.wp-block-post-content']).p?.color).toBe('rgb(2, 2, 2)')
  })

  it('skips a first match inside an opacity: 0 ancestor, such as a closed drawer overlay', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content">' +
      '<div style="opacity: 0" aria-hidden="true"><div><p style="color: rgb(1, 1, 1)">in drawer</p></div></div>' +
      '</div>'
    expect(run(['.wp-block-post-content']).p).toBeNull()
  })

  it('keeps a match that is only partly transparent', () => {
    document.body.innerHTML =
      '<div class="wp-block-post-content">' +
      '<div style="opacity: 0.5"><p style="color: rgb(5, 5, 5)">faded</p></div></div>'
    expect(run(['.wp-block-post-content']).p?.color).toBe('rgb(5, 5, 5)')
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

describe('waitForAnimations', () => {
  type FakeAnimation = { finished: Promise<unknown> }
  const setAnimations = (animations: FakeAnimation[] | undefined) => {
    ;(document as unknown as { getAnimations?: () => FakeAnimation[] }).getAnimations =
      animations && (() => animations)
  }
  const deferred = () => {
    let resolve!: () => void
    let reject!: (error: Error) => void
    const promise = new Promise<void>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }
  const settled = (promise: Promise<void>) => {
    const state = { done: false }
    void promise.then(() => {
      state.done = true
    })
    return state
  }

  afterEach(() => {
    vi.useRealTimers()
    delete (document as unknown as { getAnimations?: unknown }).getAnimations
  })

  it('resolves only once every running animation has finished', async () => {
    const first = deferred()
    const second = deferred()
    setAnimations([{ finished: first.promise }, { finished: second.promise }])
    const state = settled(waitForAnimations())
    first.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(state.done).toBe(false)
    second.resolve()
    await vi.waitFor(() => expect(state.done).toBe(true))
  })

  it('treats a cancelled animation as finished', async () => {
    const cancelled = deferred()
    setAnimations([{ finished: cancelled.promise }])
    const wait = waitForAnimations()
    cancelled.reject(new Error('AbortError'))
    await expect(wait).resolves.toBeUndefined()
  })

  it('stops waiting after the timeout when an animation never finishes', async () => {
    vi.useFakeTimers()
    setAnimations([{ finished: new Promise(() => {}) }])
    const state = settled(waitForAnimations(500))
    await vi.advanceTimersByTimeAsync(499)
    expect(state.done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(state.done).toBe(true)
  })

  it('defaults the timeout to two seconds', async () => {
    vi.useFakeTimers()
    setAnimations([{ finished: new Promise(() => {}) }])
    const state = settled(waitForAnimations())
    await vi.advanceTimersByTimeAsync(1999)
    expect(state.done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(state.done).toBe(true)
  })

  it('resolves at once when nothing is animating or getAnimations is missing', async () => {
    setAnimations([])
    await expect(waitForAnimations()).resolves.toBeUndefined()
    setAnimations(undefined)
    await expect(waitForAnimations()).resolves.toBeUndefined()
  })

  it('is serialisable', async () => {
    vi.useFakeTimers()
    setAnimations([{ finished: new Promise(() => {}) }])
    const rebuilt = new Function('return (' + waitForAnimations.toString() + ')')() as (
      timeout?: number
    ) => Promise<void>
    const state = settled(rebuilt(300))
    await vi.advanceTimersByTimeAsync(300)
    expect(state.done).toBe(true)
  })
})
