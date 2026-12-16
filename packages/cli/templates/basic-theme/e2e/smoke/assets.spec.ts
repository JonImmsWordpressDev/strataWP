import { test, expect } from '@playwright/test'

// A theme file that a template, part, theme.json or the manifest still points
// at but that is missing (a removed stylesheet, font or script) loads as a 404
// without breaking the layout, so check every same-origin asset request.
const routes = [
  { name: 'home', path: '/' },
  { name: 'single post', path: '/?p=1' },
]

for (const route of routes) {
  test(`every theme asset loads: ${route.name}`, async ({ page, baseURL }) => {
    const origin = new URL(baseURL ?? 'http://localhost:8888').origin
    const failed: string[] = []
    page.on('response', (response) => {
      const request = response.request()
      if (request.isNavigationRequest() || new URL(response.url()).origin !== origin) return
      if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`)
    })
    page.on('requestfailed', (request) => {
      if (new URL(request.url()).origin === origin) {
        failed.push(`${request.failure()?.errorText ?? 'failed'} ${request.url()}`)
      }
    })
    await page.goto(route.path, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    expect(failed).toEqual([])
  })
}
