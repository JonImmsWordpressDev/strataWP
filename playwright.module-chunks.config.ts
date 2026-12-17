import { createSmokeConfig } from '@stratawp/testing/config'

// Chromium only: the spec counts network requests, and a second engine adds
// run time without testing anything core does differently per browser.
export default createSmokeConfig({ testDir: './e2e/module-chunks', browsers: ['chromium'] })
