import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

/*
 * Checks the editor's pattern registry as the block editor sees it: what the
 * inserter offers a person editing a page. Needs the parity wp-env, a login
 * through the parity storageState, and records nothing in the parity report.
 */

interface RegistryPattern {
  name: string
  categories?: string[]
  block_types?: string[]
  post_types?: string[]
  inserter?: boolean
  source?: string
}

interface Registry {
  textdomain: string
  patterns: RegistryPattern[]
  categories: string[]
}

declare global {
  interface Window {
    wp?: { apiFetch?: (options: { path: string }) => Promise<unknown> }
  }
}

const PAGE_PATTERNS = ['page-home', 'page-about', 'page-pricing']

async function readRegistry(page: Page): Promise<Registry> {
  await page.goto('/wp-admin/post-new.php', { waitUntil: 'load' })
  await page.waitForFunction(() => Boolean(window.wp?.apiFetch))

  return page.evaluate(async () => {
    const apiFetch = window.wp?.apiFetch
    if (!apiFetch) throw new Error('window.wp.apiFetch is not available')
    const [patterns, categories, themes] = await Promise.all([
      apiFetch({ path: '/wp/v2/block-patterns/patterns' }),
      apiFetch({ path: '/wp/v2/block-patterns/categories' }),
      apiFetch({ path: '/wp/v2/themes?status=active' }),
    ])
    return {
      textdomain: String((themes as { textdomain: string }[])[0]?.textdomain ?? ''),
      patterns: patterns as RegistryPattern[],
      categories: (categories as { name: string }[]).map((category) => category.name),
    }
  })
}

test.describe('editor pattern registry', () => {
  // Read once, in one page. This file sorts after parity.spec.ts so a registry
  // regression cannot use up the CI failure budget before the parity pages run.
  let registry: Registry
  let themePatterns: RegistryPattern[]

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage()
    try {
      registry = await readRegistry(page)
    } finally {
      await page.close()
    }
    expect(registry.textdomain, 'active theme text domain').not.toBe('')
    themePatterns = registry.patterns.filter((pattern) =>
      pattern.name.startsWith(`${registry.textdomain}/`)
    )
    expect(themePatterns.length, `patterns named ${registry.textdomain}/*`).toBeGreaterThan(0)
  })

  // The patterns endpoint loads Pattern Directory patterns itself (its
  // get_items() calls _load_remote_block_patterns()), so a directory pattern
  // that slips past the theme's filters does show up here. The `source` field
  // is set only on core and directory patterns, never on theme patterns.
  test('shows only theme and plugin patterns', () => {
    const unexpected = registry.patterns
      .filter(
        (pattern) =>
          pattern.source === 'core' || (pattern.source ?? '').startsWith('pattern-directory')
      )
      .map((pattern) => `${pattern.name} (source: ${pattern.source})`)

    expect(unexpected, 'core or Pattern Directory patterns in the registry').toEqual([])

    // Theme patterns carry no `source` in the REST response, so also check by
    // name: core and core-keyword directory patterns are registered as
    // `core/*`, and the other directory patterns under a bare sanitized title
    // with no namespace. Theme and plugin patterns are `<namespace>/<name>`.
    const byName = registry.patterns
      .filter((pattern) => pattern.name.startsWith('core/') || !pattern.name.includes('/'))
      .map((pattern) => pattern.name)
    expect(byName, 'core or Pattern Directory patterns, by name').toEqual([])
  })

  test('every theme pattern is in a registered category', () => {
    const registered = new Set(registry.categories)
    expect(
      themePatterns.some((pattern) => (pattern.categories ?? []).length > 0),
      'at least one theme pattern has a category'
    ).toBe(true)
    const unregistered = themePatterns.flatMap((pattern) =>
      (pattern.categories ?? [])
        .filter((category) => !registered.has(category))
        .map((category) => `${pattern.name} -> ${category}`)
    )

    expect(unregistered, 'theme patterns using a category that is not registered').toEqual([])
  })

  test('page patterns are offered for new pages', () => {
    const problems = PAGE_PATTERNS.flatMap((slug) => {
      const name = `${registry.textdomain}/${slug}`
      const pattern = registry.patterns.find((candidate) => candidate.name === name)
      if (!pattern) return [`${name} is not registered`]
      const found: string[] = []
      if (!(pattern.block_types ?? []).includes('core/post-content')) {
        found.push(`${name} lacks block type core/post-content`)
      }
      if (!(pattern.post_types ?? []).includes('page')) {
        found.push(`${name} lacks post type page`)
      }
      return found
    })

    expect(problems, 'page starter patterns').toEqual([])
  })

  test('dark patterns stay out of the inserter', () => {
    const dark = themePatterns.filter((pattern) => pattern.name.endsWith('-dark'))
    expect(dark.length, `patterns named ${registry.textdomain}/*-dark`).toBeGreaterThan(0)
    const visible = dark
      .filter((pattern) => pattern.inserter !== false)
      .map((pattern) => pattern.name)

    expect(visible, 'dark patterns shown in the inserter').toEqual([])
  })
})
