import { test, expect } from '@playwright/test'

test("the header shows the site's own pages and the site title leads home", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/this-page-does-not-exist-404/', { waitUntil: 'domcontentloaded' })
  const header = page.getByRole('banner')
  await expect(header.getByRole('link', { name: 'Sample Page' })).toBeVisible()
  await header.locator('.wp-block-site-title a').click()
  await page.waitForURL((url) => url.pathname === '/')
})

test('the skip link moves keyboard focus past the header', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/sample-page/', { waitUntil: 'load' })
  await page.keyboard.press('Tab')
  await expect(page.locator(':focus')).toHaveText('Skip to content')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  const inHeader = await page.evaluate(
    () => !!document.activeElement?.closest('header.site-header')
  )
  expect(inHeader).toBe(false)
})

test('mobile menu opens and closes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const open = page.getByRole('button', { name: 'Open menu' })
  await expect(open).toBeVisible()
  await open.click()
  const overlay = page.locator('.wp-block-navigation__responsive-container.is-menu-open')
  await expect(overlay).toBeVisible()
  // The overlay is position: fixed. A filter, transform or backdrop-filter on
  // the header would size it to the header, not the screen, and hide the menu.
  const box = await overlay.boundingBox()
  expect(box?.width).toBeCloseTo(375, 0)
  expect(box?.height).toBeCloseTo(800, 0)
  await expect(overlay.getByRole('link', { name: 'Sample Page' })).toBeVisible()
  await page.getByRole('button', { name: 'Close menu' }).click()
  // The container stays in the DOM when closed; only the open-state class goes.
  await expect(overlay).toHaveCount(0)
  await expect(open).toBeVisible()
})
