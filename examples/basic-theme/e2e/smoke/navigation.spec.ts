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

test('the menu script loads only when the menu button is used', async ({ page }) => {
  const runtime: string[] = []
  page.on('request', (request) => {
    if (/script-modules\/(interactivity|block-library\/navigation)\//.test(request.url())) {
      runtime.push(request.url())
    }
  })
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/', { waitUntil: 'networkidle' })
  expect(runtime).toEqual([])
  const open = page.getByRole('button', { name: 'Open menu' })
  await open.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Menu' })
  await expect(dialog).toBeVisible()
  expect(runtime.length).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(open).toBeFocused()
})

test('Escape closes the menu even in the frame it opens', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/', { waitUntil: 'networkidle' })
  // Press Escape from inside the page, the moment the menu opens: a key press sent by the test
  // runner arrives too late to catch the loader opening the menu again.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const menu = document.querySelector('.wp-block-navigation__responsive-container')!
        const observer = new MutationObserver(() => {
          if (!menu.classList.contains('is-menu-open')) return
          observer.disconnect()
          document.activeElement!.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
          )
          resolve()
        })
        observer.observe(menu, { attributes: true, attributeFilter: ['class'] })
        const open = document.querySelector<HTMLElement>(
          '.wp-block-navigation__responsive-container-open'
        )!
        open.focus()
        open.click()
      })
  )
  // Long enough for a second click to have opened it again.
  await page.waitForTimeout(500)
  await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0)
})
