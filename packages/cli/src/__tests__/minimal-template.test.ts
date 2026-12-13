import { describe, it, expect } from 'vitest'
// create.ts runs its CLI on import, so the builder lives in its own module
// (create.ts re-exports it).
import { buildMinimalFunctionsPhp } from '../minimal-functions'
import { buildMinimalPackageJson } from '../minimal-package-json'
import { getCliVersion, getTemplateDependencies } from '../version'

describe('minimal template functions.php', () => {
  it('registers generated blocks from dist inside init', () => {
    const php = buildMinimalFunctionsPhp('my-theme')
    expect(php).toContain("add_action( 'init'")
    expect(php).toContain('/inc/blocks-generated.php')
    expect(php).toContain('/dist/blocks/')
    expect(php).toContain('file_exists')
  })
})

describe('minimal template package.json', () => {
  const config = {
    slug: 'my-theme',
    description: 'A theme',
    author: 'Someone',
    template: 'minimal',
    typescript: true,
  }

  it('pins the vite plugin from templateDependencies, not ^0.2.0', () => {
    const pkg = buildMinimalPackageJson(config, {
      cliVersion: '2.4.2',
      templateDependencies: { '@stratawp/vite-plugin': '^0.3.0' },
    })
    expect(pkg.devDependencies['@stratawp/vite-plugin']).toBe('^0.3.0')
    expect(pkg.devDependencies['@stratawp/cli']).toBe('^2.4.2')
    expect(JSON.stringify(pkg)).not.toContain('^0.2.0')
  })

  it('uses the real CLI templateDependencies and version', () => {
    const pkg = buildMinimalPackageJson(config, {
      cliVersion: getCliVersion(),
      templateDependencies: getTemplateDependencies(),
    })
    expect(pkg.devDependencies['@stratawp/vite-plugin']).not.toBe('^0.2.0')
    expect(pkg.devDependencies['@stratawp/cli']).not.toBe('^0.2.0')
    expect(pkg.devDependencies['@stratawp/vite-plugin']).toMatch(/^\^\d+\.\d+\.\d+$/)
    expect(pkg.devDependencies['@stratawp/cli']).toBe(`^${getCliVersion()}`)
  })

  it('falls back to latest when templateDependencies lacks the plugin', () => {
    const pkg = buildMinimalPackageJson(config, { cliVersion: '2.4.2', templateDependencies: {} })
    expect(pkg.devDependencies['@stratawp/vite-plugin']).toBe('latest')
  })
})
