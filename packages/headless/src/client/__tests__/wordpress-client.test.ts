import { afterEach, describe, expect, it, vi } from 'vitest'
import { WordPressClient } from '../wordpress-client.js'
import { getAllPages, getAllPosts } from '../../integrations/nextjs.js'

function stubFetch(totalPages = 1) {
  const fetch = vi.fn(
    async (_input: Request | string | URL, _init?: Record<string, unknown>) =>
      new Response('[]', {
        headers: { 'content-type': 'application/json', 'x-wp-totalpages': String(totalPages) },
      })
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

const client = () => new WordPressClient({ baseUrl: 'https://example.test' })

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('WordPressClient fetch options', () => {
  it('passes revalidate and tags to fetch as next', async () => {
    const fetch = stubFetch()
    await client().getPosts(
      { per_page: 1 },
      { cache: 'force-cache', revalidate: 60, tags: ['wp:post'] }
    )
    const [request, init] = fetch.mock.calls[0]
    expect(init?.next).toEqual({ revalidate: 60, tags: ['wp:post'] })
    expect((request as Request).cache).toBe('force-cache')
  })

  it('passes revalidate: false and tags alone', async () => {
    const fetch = stubFetch()
    await client().getPost(5, {}, { revalidate: false })
    expect(fetch.mock.calls[0][1]?.next).toEqual({ revalidate: false })

    await client().getPage(7, {}, { tags: ['wp:page:7'] })
    expect(fetch.mock.calls[1][1]?.next).toEqual({ tags: ['wp:page:7'] })
  })

  it('sends no next option when neither is set', async () => {
    const fetch = stubFetch()
    await client().getCategories()
    await client().get('settings', { cache: 'no-store' })
    expect(fetch.mock.calls[0][1]?.next).toBeUndefined()
    expect(fetch.mock.calls[1][1]?.next).toBeUndefined()
  })

  it('tags every page of getAllPosts and getAllPages by default', async () => {
    const fetch = stubFetch(2)
    await getAllPosts(client())
    expect(fetch).toHaveBeenCalledTimes(2)
    for (const [request, init] of fetch.mock.calls) {
      expect(init?.next).toEqual({ tags: ['wp:post'] })
      expect((request as Request).cache).toBe('force-cache')
    }

    fetch.mockClear()
    await getAllPages(client())
    expect(fetch.mock.calls[0][1]?.next).toEqual({ tags: ['wp:page'] })
  })

  it('uses the options getAllPosts is given', async () => {
    const fetch = stubFetch()
    await getAllPosts(client(), {}, { revalidate: 300, tags: ['blog'] })
    const [request, init] = fetch.mock.calls[0]
    expect(init?.next).toEqual({ revalidate: 300, tags: ['blog'] })
    expect((request as Request).cache).toBe('default')
  })
})
