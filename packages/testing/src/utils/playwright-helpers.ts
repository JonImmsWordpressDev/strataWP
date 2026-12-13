/**
 * Playwright E2E Testing Helpers
 * Helper functions for WordPress E2E testing with Playwright
 */

import type { Page, Locator, Frame } from '@playwright/test'

/**
 * WordPress login helper
 */
export async function wpLogin(
  page: Page,
  username: string = 'admin',
  password: string = 'password'
) {
  await page.goto('/wp-login.php')
  await page.fill('#user_login', username)
  await page.fill('#user_pass', password)
  await page.click('#wp-submit')
  await page.waitForLoadState('networkidle')
}

/**
 * WordPress logout helper
 */
export async function wpLogout(page: Page) {
  await page.goto('/wp-login.php?action=logout')
  await page.click('a') // Confirm logout
  await page.waitForLoadState('networkidle')
}

/**
 * Navigate to block editor
 */
export async function openBlockEditor(page: Page, postType: string = 'post') {
  await page.goto(`/wp-admin/post-new.php?post_type=${postType}`)
  await page.waitForSelector('.block-editor')
}

/**
 * Insert a block in the editor
 */
export async function insertBlock(page: Page, blockName: string) {
  // Click the block inserter
  await page.click('.block-editor-inserter__toggle')

  // Search for the block
  await page.fill('.block-editor-inserter__search input', blockName)

  // Click the block
  await page.click(`button[aria-label*="${blockName}"]`)

  // Wait for block to be inserted
  await page.waitForSelector(`[data-type*="${blockName}"]`)
}

/**
 * Get block by type
 */
export function getBlock(page: Page, blockType: string): Locator {
  return page.locator(`[data-type="${blockType}"]`)
}

/**
 * Get selected block
 */
export function getSelectedBlock(page: Page): Locator {
  return page.locator('.is-selected')
}

/**
 * Type in block
 */
export async function typeInBlock(page: Page, blockType: string, text: string) {
  const block = getBlock(page, blockType)
  await block.click()
  await block.type(text)
}

/**
 * Update block attribute via inspector
 */
export async function updateBlockAttribute(
  page: Page,
  attributeName: string,
  value: string | number | boolean
) {
  // Open inspector if not open
  const inspectorButton = page.locator('button[aria-label="Settings"]')
  if (await inspectorButton.isVisible()) {
    await inspectorButton.click()
  }

  // Find and update the control
  const control = page.locator(`[aria-label*="${attributeName}"]`)
  await control.fill(String(value))
}

/**
 * Publish post
 */
export async function publishPost(page: Page) {
  const publishButton = page.locator('.editor-post-publish-button__button')

  // Click publish panel button
  await publishButton.first().click()

  // Click final publish button
  await publishButton.last().click()

  // Wait for success notice
  await page.waitForSelector('.components-snackbar')
}

/**
 * Save draft
 */
export async function saveDraft(page: Page) {
  await page.click('.editor-post-save-draft')
  await page.waitForSelector('.is-saved')
}

/**
 * Preview post
 */
export async function previewPost(page: Page): Promise<Page> {
  const [previewPage] = await Promise.all([
    page.context().waitForEvent('page'),
    page.click('.editor-post-preview'),
  ])

  await previewPage.waitForLoadState('networkidle')
  return previewPage
}

/**
 * Check if block exists
 */
export async function blockExists(page: Page, blockType: string): Promise<boolean> {
  return (await getBlock(page, blockType).count()) > 0
}

/**
 * Get block count
 */
export async function getBlockCount(page: Page, blockType?: string): Promise<number> {
  if (blockType) {
    return await getBlock(page, blockType).count()
  }
  return await page.locator('[data-type]').count()
}

/**
 * Select block
 */
export async function selectBlock(page: Page, blockType: string) {
  await getBlock(page, blockType).click()
}

/**
 * Delete block
 */
export async function deleteBlock(page: Page, blockType: string) {
  await selectBlock(page, blockType)
  await page.keyboard.press('Backspace')
}

/**
 * Move block up
 */
export async function moveBlockUp(page: Page, blockType: string) {
  await selectBlock(page, blockType)
  await page.click('button[aria-label="Move up"]')
}

/**
 * Move block down
 */
export async function moveBlockDown(page: Page, blockType: string) {
  await selectBlock(page, blockType)
  await page.click('button[aria-label="Move down"]')
}

/**
 * Wait for WordPress admin
 */
export async function waitForWPAdmin(page: Page) {
  await page.waitForSelector('#wpadminbar')
}

/**
 * Navigate to WordPress admin page
 */
export async function goToWPAdmin(page: Page, path: string = '') {
  await page.goto(`/wp-admin/${path}`)
  await waitForWPAdmin(page)
}

/**
 * Check if user is logged in
 */
export async function isLoggedIn(page: Page): Promise<boolean> {
  await page.goto('/wp-admin/')
  return page.url().includes('/wp-admin/')
}

/**
 * Take accessible screenshot
 */
export async function takeA11yScreenshot(page: Page, name: string) {
  await page.screenshot({
    path: `screenshots/${name}.png`,
    fullPage: true,
  })
}

/**
 * Check for console errors
 */
export function setupConsoleErrorTracking(page: Page): string[] {
  const errors: string[] = []

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(msg.text())
    }
  })

  page.on('pageerror', (error) => {
    errors.push(error.message)
  })

  return errors
}

/**
 * URL of the post editor for a post ID
 */
export function postEditorUrl(postId: number): string {
  return `/wp-admin/post.php?post=${postId}&action=edit`
}

/**
 * URL of the Site Editor canvas for a template or template part
 */
export function siteEditorUrl(opts: {
  postType: 'wp_template' | 'wp_template_part'
  postId: string
}): string {
  return `/wp-admin/site-editor.php?postType=${opts.postType}&postId=${encodeURIComponent(opts.postId)}&canvas=edit`
}

/** How long each editor readiness wait may take before the test fails */
export const EDITOR_READY_TIMEOUT = 30_000

/**
 * Resolve the editor canvas with one wait for either the editor-canvas
 * iframe or a non-iframed `.editor-styles-wrapper` in the page: the content
 * frame when the iframe matched, otherwise the page itself. Times out after
 * EDITOR_READY_TIMEOUT instead of falling back silently.
 */
export async function editorCanvas(page: Page): Promise<Frame | Page> {
  const handle = await page.waitForSelector(
    'iframe[name="editor-canvas"], .editor-styles-wrapper',
    {
      state: 'attached',
      timeout: EDITOR_READY_TIMEOUT,
    }
  )
  const iframed = await handle.evaluate((element) => element.tagName === 'IFRAME')
  if (!iframed) return page
  const frame = await handle.contentFrame()
  if (!frame) throw new Error('The editor-canvas iframe has no content frame')
  return frame
}

/**
 * True once every stylesheet link in the document has loaded (has a sheet).
 * Runs in the browser through waitForFunction, so it must stay self-contained.
 */
export function stylesheetsLoaded(doc: Document = document): boolean {
  return Array.from(
    doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]:not([disabled])')
  ).every((link) => link.sheet !== null)
}

/**
 * True once no core/pattern block is left in the editor canvas. A pattern
 * block renders as an empty placeholder until the editor has fetched the
 * registered patterns, then replaces itself with the pattern's blocks; the
 * front end renders those blocks straight away. Runs in the browser through
 * waitForFunction, so it must stay self-contained.
 */
export function patternsResolved(doc: Document = document): boolean {
  return doc.querySelector('.editor-styles-wrapper [data-type="core/pattern"]') === null
}

/**
 * Close welcome guides and other editor modals (Escape, at most 3 times)
 */
export async function dismissEditorModals(page: Page): Promise<void> {
  for (let i = 0; i < 3; i++) {
    if (!(await page.isVisible('.components-modal__screen-overlay'))) return
    await page.keyboard.press('Escape')
  }
}

async function readyCanvas(page: Page, blocks: string): Promise<Frame | Page> {
  const canvas = await editorCanvas(page)
  await canvas.waitForSelector(`.editor-styles-wrapper ${blocks}`, {
    state: 'attached',
    timeout: EDITOR_READY_TIMEOUT,
  })
  await canvas.waitForFunction(patternsResolved, undefined, { timeout: EDITOR_READY_TIMEOUT })
  await canvas.waitForFunction(stylesheetsLoaded, undefined, { timeout: EDITOR_READY_TIMEOUT })
  await dismissEditorModals(page)
  return canvas
}

/**
 * Open the post editor and return its canvas once post content blocks have
 * rendered, every pattern block has resolved into its blocks and every
 * canvas stylesheet has loaded
 */
export async function openPostEditor(page: Page, postId: number): Promise<Frame | Page> {
  await page.goto(postEditorUrl(postId))
  return readyCanvas(page, '.wp-block-post-content [data-block]')
}

/**
 * Open the Site Editor for a template or part and return its canvas once
 * blocks have rendered, every pattern block has resolved into its blocks and
 * every canvas stylesheet has loaded
 */
export async function openSiteEditor(
  page: Page,
  opts: { postType: 'wp_template' | 'wp_template_part'; postId: string }
): Promise<Frame | Page> {
  await page.goto(siteEditorUrl(opts))
  return readyCanvas(page, '[data-block]')
}
