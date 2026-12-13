import { chromium } from '@playwright/test'
import type { FullConfig } from '@playwright/test'
import { mkdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { checkSiteReachable } from './global-setup'

/** The slice of Playwright the login uses, so tests can fake it without a browser. */
export interface LoginPageLike {
  goto(url: string): Promise<unknown>
  fill(selector: string, value: string): Promise<unknown>
  click(selector: string): Promise<unknown>
  waitForURL(url: string | RegExp): Promise<unknown>
}

export interface LoginContextLike {
  newPage(): Promise<LoginPageLike>
  storageState(options: { path: string }): Promise<unknown>
  close(): Promise<void>
}

export interface BrowserLike {
  newContext(options: { baseURL: string }): Promise<LoginContextLike>
}

export interface AdminCredentials {
  user: string
  password: string
}

/** Logs in through wp-login.php in a fresh context and saves its storage state to `path`. */
export async function loginAndSaveState(
  browser: BrowserLike,
  baseURL: string,
  path: string,
  creds: AdminCredentials
): Promise<void> {
  const context = await browser.newContext({ baseURL })
  try {
    const page = await context.newPage()
    await page.goto('/wp-login.php')
    await page.fill('#user_login', creds.user)
    await page.fill('#user_pass', creds.password)
    await page.click('#wp-submit')
    await page.waitForURL(/\/wp-admin\//)
    await mkdir(dirname(path), { recursive: true })
    await context.storageState({ path })
  } finally {
    await context.close()
  }
}

/**
 * Checks WordPress answers, clears results from an earlier run, then logs in
 * once and saves the admin session for every parity test to reuse.
 */
export default async function parityGlobalSetup(config: FullConfig): Promise<void> {
  const use = config.projects[0]?.use
  const baseURL = use?.baseURL
  const statePath = use?.storageState
  if (!baseURL || typeof statePath !== 'string') {
    throw new Error(
      'StrataWP parity tests: use createParityConfig() so baseURL and storageState are set.'
    )
  }

  await checkSiteReachable(baseURL, fetch, 'parity tests')

  const outputDir = String(config.metadata.parityOutputDir ?? 'parity-results')
  await rm(join(outputDir, 'results.jsonl'), { force: true })

  const browser = await chromium.launch()
  try {
    await loginAndSaveState(browser, baseURL, statePath, {
      user: process.env.WP_ADMIN_USER ?? 'admin',
      password: process.env.WP_ADMIN_PASSWORD ?? 'password',
    })
  } finally {
    await browser.close()
  }
}
