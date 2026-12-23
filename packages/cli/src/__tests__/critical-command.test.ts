import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  criticalCommand,
  extractCritical,
  mergeCriticalCss,
  rewriteThemeStylesheets,
} from '../commands/critical.js'

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'critical')
const page = (name: string) => fs.readFile(path.join(fixtures, name), 'utf8')

let theme: string

beforeEach(async () => {
  theme = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-critical-'))
  await fs.cp(path.join(fixtures, 'theme-build'), path.join(theme, 'dist'), { recursive: true })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(async () => {
  process.exitCode = undefined
  vi.restoreAllMocks()
  await fs.rm(theme, { recursive: true, force: true })
})

function fakeFetch(pages: Record<string, string | number>) {
  return vi.fn(async (url: string) => {
    const body = pages[url]
    if (typeof body === 'number') return { ok: false, status: body, text: async () => '' }
    if (body === undefined) throw new Error('connect ECONNREFUSED')
    return { ok: true, status: 200, text: async () => body }
  })
}

describe('rewriteThemeStylesheets', () => {
  it('points dist/css links at dist-relative paths, with either quote and a ?ver', async () => {
    const { html, count } = rewriteThemeStylesheets(await page('home.html'))
    expect(count).toBe(1)
    expect(html).toContain("href='css/main.css'")
    expect(html).not.toContain('localhost:8888/wp-content')
  })

  it('leaves other stylesheets alone and counts nothing when the theme sheet is missing', () => {
    const html = '<link rel="stylesheet" href="https://example.test/wp-includes/css/dashicons.css">'
    expect(rewriteThemeStylesheets(html)).toEqual({ html, count: 0 })
  })
})

describe('extractCritical', () => {
  it('keeps only the rules the page uses, minified, without the page’s own inline styles', async () => {
    const { html } = rewriteThemeStylesheets(await page('home.html'))
    const css = await extractCritical(html, path.join(theme, 'dist'))

    expect(css).toContain('.site-header{display:flex;padding:1rem}')
    expect(css).toContain('.hero__title{font-size:3rem}')
    expect(css).toMatch(/@media \(min-width: 782px\) ?\{\.site-header\{padding:2rem\}\}/)
    expect(css).not.toContain('wp-block-post-template')
    expect(css).not.toContain('comments-area')
    expect(css).not.toContain('--wp--preset--color--base')
    expect(css).not.toMatch(/\n/)
  })

  it('keeps rules whose whole selector is a :where(), :is() or :not()', async () => {
    const rules = [
      ':where(a,button){order:1}',
      ':is(.absent,a):hover{order:2}',
      ':where(a:not(.b),p){order:3}',
      ':not(b){order:4}',
      ':where(a){order:5}',
    ]
    const unused = ':where(.absent){order:6}:where(form) :where(.absent){order:7}'
    await fs.writeFile(path.join(theme, 'dist', 'css', 'where.css'), rules.join('') + unused)
    const css = await extractCritical(
      '<html><head><link rel="stylesheet" href="css/where.css"></head><body><a href="/">Home</a></body></html>',
      path.join(theme, 'dist')
    )

    expect(css).toBe(rules.join(''))
  })
})

describe('mergeCriticalCss', () => {
  it('keeps source order, adds rules new to later pages after their neighbours, and drops repeats', () => {
    expect(mergeCriticalCss(['a{x:1}c{x:3}', 'a{x:1}b{x:2}c{x:3}d{x:4}', '', 'c{x:3}e{x:5}'])).toBe(
      'a{x:1}b{x:2}c{x:3}e{x:5}d{x:4}'
    )
  })

  it('treats an at-rule block as one unit', () => {
    expect(
      mergeCriticalCss(['@media (min-width:1px){a{x:1}}', '@media (min-width:1px){a{x:1}}'])
    ).toBe('@media (min-width:1px){a{x:1}}')
  })
})

describe('criticalCommand', () => {
  it('merges every --url into dist/critical/critical.css', async () => {
    const fetch = fakeFetch({
      'http://localhost:8888/': await page('home.html'),
      'http://localhost:8888/blog/': await page('blog.html'),
    })

    await criticalCommand(
      { url: ['http://localhost:8888/', 'http://localhost:8888/blog/'] },
      { fetch, cwd: theme }
    )

    expect(process.exitCode).toBeUndefined()
    const css = await fs.readFile(path.join(theme, 'dist', 'critical', 'critical.css'), 'utf8')
    expect(css).toContain('.hero__title{font-size:3rem}')
    expect(css).toContain('.wp-block-post-template{display:grid}')
    expect(css.match(/\.site-header\{display:flex/g)).toHaveLength(1)
    expect(css).not.toContain('comments-area')
    expect(css.indexOf('.site-header{display:flex')).toBeLessThan(css.indexOf('.hero__title'))
  })

  it('uses WP_BASE_URL, then localhost:8888, when no --url is given', async () => {
    const fetch = fakeFetch({ 'http://localhost:8888/': await page('home.html') })
    vi.stubEnv('WP_BASE_URL', '')
    await criticalCommand({}, { fetch, cwd: theme })
    expect(fetch).toHaveBeenCalledWith('http://localhost:8888/')

    vi.stubEnv('WP_BASE_URL', 'http://site.test/')
    const fetch2 = fakeFetch({ 'http://site.test/': await page('home.html') })
    await criticalCommand({}, { fetch: fetch2, cwd: theme })
    expect(fetch2).toHaveBeenCalledWith('http://site.test/')
    vi.unstubAllEnvs()
  })

  it('writes to --out and reads from --dist when given', async () => {
    const fetch = fakeFetch({ 'http://x.test/': await page('home.html') })
    await criticalCommand(
      { url: ['http://x.test/'], dist: 'dist', out: 'build/critical.css' },
      { fetch, cwd: theme }
    )
    await expect(fs.readFile(path.join(theme, 'build', 'critical.css'), 'utf8')).resolves.toContain(
      '.hero__title'
    )
  })

  it('exits 1 without writing when there is no build', async () => {
    await fs.rm(path.join(theme, 'dist'), { recursive: true })
    const fetch = fakeFetch({})
    await criticalCommand({ url: ['http://x.test/'] }, { fetch, cwd: theme })
    expect(process.exitCode).toBe(1)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('exits 1 when a page cannot be fetched or returns an error status', async () => {
    await criticalCommand({ url: ['http://down.test/'] }, { fetch: fakeFetch({}), cwd: theme })
    expect(process.exitCode).toBe(1)

    process.exitCode = undefined
    await criticalCommand(
      { url: ['http://x.test/'] },
      { fetch: fakeFetch({ 'http://x.test/': 500 }), cwd: theme }
    )
    expect(process.exitCode).toBe(1)
    await expect(fs.access(path.join(theme, 'dist', 'critical'))).rejects.toThrow()
  })

  it('exits 1 when the page does not load the theme stylesheet', async () => {
    const fetch = fakeFetch({ 'http://x.test/': '<html><head></head><body></body></html>' })
    await criticalCommand({ url: ['http://x.test/'] }, { fetch, cwd: theme })
    expect(process.exitCode).toBe(1)
  })
})
