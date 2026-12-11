import { describe, it, expect } from 'vitest'
import path from 'path'
import { fileURLToPath } from 'url'

// The template is outside this package's rootDir, so load it at run time.
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pathsModule = path.join(
  __dirname,
  '..',
  '..',
  '..',
  'templates',
  'frontends',
  'nextjs',
  'lib',
  'paths.ts'
)
const { matchByPath, relativePath } = (await import(pathsModule)) as {
  matchByPath: <T extends { link: string }>(
    items: readonly T[],
    segments: readonly string[]
  ) => T | null
  relativePath: (link: string) => string
}

const page = (id: number, link: string) => ({ id, link })

describe('Next.js frontend template: matchByPath', () => {
  const teams = [
    page(10, 'http://wp.test/about-us/team/'),
    page(20, 'http://wp.test/services/team/'),
  ]

  it('picks the child page whose permalink is the requested path', () => {
    expect(matchByPath(teams, ['about-us', 'team'])?.id).toBe(10)
    expect(matchByPath(teams, ['services', 'team'])?.id).toBe(20)
  })

  it('returns null when only the last segment matches', () => {
    expect(matchByPath(teams, ['no-such-parent', 'team'])).toBeNull()
    expect(matchByPath(teams, ['team'])).toBeNull()
    expect(
      matchByPath([page(1, 'http://wp.test/hello-world/')], ['anything', 'hello-world'])
    ).toBeNull()
  })

  it('matches dated post permalinks and top-level pages', () => {
    expect(
      matchByPath([page(1, 'http://wp.test/2026/12/hello-world/')], ['2026', '12', 'hello-world'])
        ?.id
    ).toBe(1)
    expect(matchByPath([page(2, 'http://wp.test/about/')], ['about'])?.id).toBe(2)
  })

  it('treats percent-encoded and decoded segments as the same path', () => {
    const items = [page(3, 'http://wp.test/caf%c3%a9/')]
    expect(matchByPath(items, ['café'])?.id).toBe(3)
    expect(matchByPath(items, ['caf%C3%A9'])?.id).toBe(3)
  })

  it('keeps relativePath behavior', () => {
    expect(relativePath('http://wp.test/about/')).toBe('/about')
    expect(relativePath('http://wp.test/')).toBe('/')
    expect(relativePath('not a url')).toBe('/')
  })
})
