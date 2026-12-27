import { test, expect } from '@playwright/test'

// Needs WooCommerce active, the store open (not "coming soon") and at least
// one purchasable product; the Smoke workflow sets that up for this theme.
// A cart or checkout template that renders nothing still returns 200 with a
// heading, so assert the controls a shopper needs to buy.
test.beforeEach(async ({ page }) => {
  const response = await page.request.get('/?rest_route=/wc/store/v1/products&per_page=1')
  expect(response.ok(), 'WooCommerce Store API answers (is WooCommerce active?)').toBe(true)
  const products = (await response.json()) as Array<{ id: number }>
  expect(products.length, 'the site has a product to buy').toBeGreaterThan(0)
  await page.goto(`/?add-to-cart=${products[0].id}`, { waitUntil: 'domcontentloaded' })
})

test('the cart lists the product and offers checkout', async ({ page }) => {
  await page.goto('/cart/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('h1')).toHaveCount(1)
  // The product name only appears once the cart has loaded; the placeholder
  // rows shown while it loads have none.
  await expect(
    page.locator('.wc-block-cart-items__row .wc-block-components-product-name').first()
  ).toBeVisible()
  await expect(page.locator('.wc-block-cart__submit-button')).toBeVisible()
})

test('the checkout shows its form and the place-order button', async ({ page }) => {
  await page.goto('/checkout/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('h1')).toHaveCount(1)
  await expect(page.locator('.wc-block-checkout__form')).toBeVisible()
  await expect(page.locator('.wc-block-components-checkout-place-order-button')).toBeVisible()
})
