import { test, expect } from '@playwright/test'
import { collectInvalidBlocks } from '@stratawp/testing/parity'
import { openSiteEditor, wpLogin } from '@stratawp/testing/playwright'

// Needs WooCommerce active, the store open (not "coming soon") and two
// products in one category, one of them with a SKU and a tag; the Smoke
// workflow sets that up for this theme. A product meta or related products
// block with no inner blocks prints nothing and the page still returns 200.

type Term = { name: string; slug: string }
type Product = {
  name: string
  sku: string
  permalink: string
  categories: Term[]
  tags: Term[]
}

test('the product page shows its meta and related products', async ({ page }) => {
  const response = await page.request.get('/?rest_route=/wc/store/v1/products&per_page=100')
  expect(response.ok(), 'WooCommerce Store API answers (is WooCommerce active?)').toBe(true)
  const products = (await response.json()) as Product[]

  const product = products.find((p) => p.sku && p.categories.length && p.tags.length)
  expect(product, 'the site has a product with a SKU, a category and a tag').toBeDefined()
  const { sku, categories, tags, permalink } = product!
  const related = products.find(
    (p) =>
      p.permalink !== permalink && p.categories.some((term) => term.slug === categories[0].slug)
  )
  expect(related, 'a second product shares its category').toBeDefined()

  await page.goto(permalink, { waitUntil: 'domcontentloaded' })

  const meta = page.locator('.wp-block-woocommerce-product-meta')
  await expect(meta).toContainText(sku)
  await expect(meta.getByRole('link', { name: categories[0].name })).toBeVisible()
  await expect(meta.getByRole('link', { name: tags[0].name })).toBeVisible()

  const collection = page.locator('.wp-block-woocommerce-product-collection')
  await expect(collection.getByRole('heading', { name: 'Related products' })).toBeVisible()
  await expect(collection.getByRole('link', { name: related!.name, exact: true })).toBeVisible()
})

test('the Site Editor opens the Single Product template without broken blocks', async ({
  page,
  browserName,
}) => {
  // What the editor makes of the markup does not differ between engines.
  test.skip(browserName !== 'chromium', 'Chromium is enough for the editor')

  // The theme's folder name, which a scaffolded theme changes.
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const bodyClass = (await page.locator('body').getAttribute('class')) ?? ''
  const stylesheet = /(?:^|\s)wp-theme-(\S+)/.exec(bodyClass)?.[1]
  expect(stylesheet, 'the body names the active theme').toBeDefined()

  // Defaults are the wp-env administrator.
  await wpLogin(page, process.env.WP_ADMIN_USER, process.env.WP_ADMIN_PASSWORD)
  const canvas = await openSiteEditor(page, {
    postType: 'wp_template',
    postId: `${stylesheet}//single-product`,
  })
  await expect(canvas.locator('[data-type="woocommerce/product-meta"]')).toBeVisible()

  // Invalid markup fails validation; a block the editor does not know becomes
  // core/missing, which counts as valid, so check for both.
  expect(await page.evaluate(collectInvalidBlocks)).toEqual([])
  await expect(canvas.locator('[data-type="core/missing"]')).toHaveCount(0)
})
