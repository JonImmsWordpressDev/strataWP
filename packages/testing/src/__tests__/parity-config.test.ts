// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { createParityConfig } from '../config'
import { loginAndSaveState } from '../parity-global-setup'
import type { BrowserLike } from '../parity-global-setup'

const original = process.env.WP_BASE_URL
const originalCI = process.env.CI

afterEach(() => {
  if (original === undefined) delete process.env.WP_BASE_URL
  else process.env.WP_BASE_URL = original
  if (originalCI === undefined) delete process.env.CI
  else process.env.CI = originalCI
})

describe('createParityConfig', () => {
  it('runs Chromium only on one worker with a saved login state', () => {
    const config = createParityConfig({ testDir: './e2e/parity' })
    expect(config.projects?.map((project) => project.name)).toEqual(['chromium'])
    expect(config.workers).toBe(1)
    expect(config.retries).toBe(0)
    expect(config.timeout).toBe(90_000)
    expect(config.testDir).toBe('./e2e/parity')
    expect(String(config.use?.storageState)).toMatch(/parity-results\/\.auth\/admin\.json$/)
    expect(config.use?.trace).toBe('retain-on-failure')
    expect(config.metadata).toEqual({ parityOutputDir: 'parity-results' })
  })

  it('uses a 1920x1080 viewport so fluid type reaches its maximum in the editor canvas', () => {
    const config = createParityConfig({ testDir: './e2e/parity' })
    expect(config.projects?.[0]?.use?.viewport).toEqual({ width: 1920, height: 1080 })
  })

  it('keeps the login state and metadata under a custom outputDir', () => {
    const config = createParityConfig({ testDir: '.', outputDir: 'out/parity' })
    expect(config.use?.storageState).toBe('out/parity/.auth/admin.json')
    expect(config.metadata).toEqual({ parityOutputDir: 'out/parity' })
  })

  it('stops after 5 failures in CI so teardown still writes the report', () => {
    process.env.CI = 'true'
    expect(createParityConfig({ testDir: '.' }).maxFailures).toBe(5)
    delete process.env.CI
    expect(createParityConfig({ testDir: '.' }).maxFailures).toBe(0)
  })

  it('wires parity global setup and teardown', () => {
    const config = createParityConfig({ testDir: '.' })
    expect(config.globalSetup).toMatch(/parity-global-setup\.js$/)
    expect(config.globalTeardown).toMatch(/parity-global-teardown\.js$/)
  })

  it('honours WP_BASE_URL', () => {
    delete process.env.WP_BASE_URL
    expect(createParityConfig({ testDir: '.' }).use?.baseURL).toBe('http://localhost:8888')
    process.env.WP_BASE_URL = 'http://env.test'
    expect(createParityConfig({ testDir: '.' }).use?.baseURL).toBe('http://env.test')
    expect(createParityConfig({ testDir: '.', baseURL: 'http://opt.test' }).use?.baseURL).toBe(
      'http://opt.test'
    )
  })
})

describe('loginAndSaveState', () => {
  it('loginAndSaveState fills the login form and saves state to the path', async () => {
    const calls: unknown[][] = []
    const browser: BrowserLike = {
      async newContext(options) {
        calls.push(['newContext', options])
        return {
          async newPage() {
            return {
              async goto(url) {
                calls.push(['goto', url])
              },
              async fill(selector, value) {
                calls.push(['fill', selector, value])
              },
              async click(selector) {
                calls.push(['click', selector])
              },
              async waitForURL(url) {
                calls.push(['waitForURL', String(url)])
              },
            }
          },
          async storageState(options) {
            calls.push(['storageState', options])
          },
          async close() {
            calls.push(['close'])
          },
        }
      },
    }

    await loginAndSaveState(browser, 'http://wp.test', '/tmp/state/admin.json', {
      user: 'editor',
      password: 'secret',
    })

    expect(calls).toContainEqual(['newContext', { baseURL: 'http://wp.test' }])
    expect(calls).toContainEqual(['goto', '/wp-login.php'])
    expect(calls).toContainEqual(['fill', '#user_login', 'editor'])
    expect(calls).toContainEqual(['fill', '#user_pass', 'secret'])
    expect(calls).toContainEqual(['click', '#wp-submit'])
    expect(calls).toContainEqual(['storageState', { path: '/tmp/state/admin.json' }])
    const names = calls.map((call) => call[0])
    expect(names.indexOf('click')).toBeLessThan(names.indexOf('storageState'))
    expect(names.at(-1)).toBe('close')
  })
})
