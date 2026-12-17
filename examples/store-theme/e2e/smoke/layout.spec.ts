import { test, expect } from '@playwright/test'

const routes = [
  { name: 'home', path: '/' },
  { name: '404', path: '/this-page-does-not-exist-404/' },
]

for (const route of routes) {
  test(`layout renders header, content and footer: ${route.name}`, async ({ page }) => {
    await page.goto(route.path, { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('banner')).toBeVisible()
    await expect(page.locator('main').first()).toBeVisible()
    await expect(page.getByRole('contentinfo')).toBeVisible()
    // Patterns that fail to resolve render nothing, silently.
    const text = (await page.locator('main').first().innerText()).trim()
    expect(text.length).toBeGreaterThan(0)
  })
}

// The front page's single h1 is the hero heading. The site title is a
// paragraph (level 0 in the header pattern), so a post or page keeps its own
// title as its only h1.
test('home has exactly one h1', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const heading = page.locator('h1')
  await expect(heading).toHaveCount(1)
  await expect(heading).toBeVisible()
})

test('a post has exactly one h1', async ({ page }) => {
  await page.goto('/?p=1', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('h1')).toHaveCount(1)
})

// WordPress adds the block-theme skip link itself; the theme must not add a second.
for (const { name, path } of [
  { name: 'home', path: '/' },
  { name: 'post', path: '/?p=1' },
]) {
  test(`${name} has exactly one skip link`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'load' })
    await expect(page.locator('a.skip-link')).toHaveCount(1)
  })
}

test('home renders the home pattern content', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  // The home pattern uses this heading text twice (hero and features section),
  // so take the first match instead of tripping Playwright's strict mode.
  await expect(
    page
      .getByRole('heading', { level: 2, name: 'Experience the next generation of WordPress.' })
      .first()
  ).toBeVisible()
})
