import { expect, test } from '@playwright/test'

// Needs the stratawp-chunk-fixture theme active (see the module-chunks
// workflow). Its dist/ holds one entry that imports one shared chunk, which
// core registers as a script module dependency, so WordPress prints a
// modulepreload link for it (#215).
const ENTRY = 'main-D4fJ9wQe.js'
const CHUNK = 'shared-Cq8bT2xk.js'

declare global {
  interface Window {
    __stratawpChunkRuns?: number
  }
}

test('the shared chunk is preloaded at its import URL and requested once', async ({ page }) => {
  const chunkRequests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith(`/${CHUNK}`)) {
      chunkRequests.push(request.url())
    }
  })

  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-stratawp-chunk', 'main')

  const entrySrc = await page.locator(`script[type="module"][src*="/${ENTRY}"]`).getAttribute('src')
  expect(entrySrc, 'the entry is printed as a script module').toBeTruthy()

  const preloadHref = await page
    .locator(`link[rel="modulepreload"][href*="/${CHUNK}"]`)
    .getAttribute('href')
  expect(preloadHref, 'the chunk gets a modulepreload link').toBeTruthy()

  // The entry imports the chunk as ./<chunk> with no query string.
  const importUrl = new URL(`./${CHUNK}`, new URL(entrySrc!, page.url())).href
  expect(new URL(preloadHref!, page.url()).href).toBe(importUrl)

  expect(chunkRequests).toEqual([importUrl])
  expect(await page.evaluate(() => window.__stratawpChunkRuns)).toBe(1)
})
