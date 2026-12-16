import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
// create.ts runs its CLI on import, so the builder lives in its own module
// (create.ts re-exports it).
import { buildMinimalFunctionsPhp } from '../minimal-functions'
import {
  buildMinimalThemeJson,
  buildMinimalMainCss,
  buildMinimalHeaderPart,
  buildMinimalFooterPart,
  buildPnpmWorkspaceYaml,
} from '../minimal-files'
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

  it('functions.php declares editor styles and registers the editor entry CSS', () => {
    const php = buildMinimalFunctionsPhp('my-theme')
    expect(php).toContain("add_theme_support( 'editor-styles' )")
    expect(php).toContain('add_editor_style(')
    expect(php).toContain("'src/js/editor.ts'")
  })

  it('functions.php stays valid PHP', () => {
    let hasPhp = true
    try {
      execFileSync('php', ['-v'], { stdio: 'ignore' })
    } catch {
      hasPhp = false
    }
    if (!hasPhp) return
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minimal-fn-'))
    const file = path.join(dir, 'functions.php')
    fs.writeFileSync(file, buildMinimalFunctionsPhp('my-theme'))
    expect(() => execFileSync('php', ['-l', file], { stdio: 'pipe' })).not.toThrow()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})

describe('minimal template files', () => {
  it('writes theme.json version 3 with base typography', () => {
    const json = buildMinimalThemeJson() as Record<string, any>
    expect(json.version).toBe(3)
    expect(json.settings.layout).toEqual({ contentSize: '800px', wideSize: '1200px' })
    expect(json.settings.typography.fontFamilies).toEqual([
      { slug: 'system-font', name: 'System Font', fontFamily: 'system-ui, sans-serif' },
    ])
    expect(json.styles.typography.fontFamily).toBe('var:preset|font-family|system-font')
  })

  it('main.css has no body font rule', () => {
    const css = buildMinimalMainCss('My Theme')
    expect(css).toContain('/* Main stylesheet for My Theme */')
    expect(css).not.toMatch(/body\s*\{/)
  })

  it('parts render one landmark each', () => {
    expect(buildMinimalHeaderPart()).not.toContain('"tagName"')
    expect(buildMinimalFooterPart()).not.toContain('"tagName"')
  })
})

describe('minimal template package.json', () => {
  const config = {
    slug: 'my-theme',
    description: 'A theme',
    author: 'Someone',
    template: 'minimal',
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

  it('adds the UnoCSS or Tailwind build dependencies for that --css choice', () => {
    const versions = { cliVersion: '2.4.2', templateDependencies: {} }
    const uno = buildMinimalPackageJson({ ...config, cssFramework: 'unocss' }, versions)
    expect(uno.devDependencies).toMatchObject({ unocss: '^66.0.0', '@unocss/vite': '^66.0.0' })
    const tw = buildMinimalPackageJson({ ...config, cssFramework: 'tailwind' }, versions)
    expect(tw.devDependencies).toMatchObject({
      tailwindcss: '^4.1.0',
      '@tailwindcss/postcss': '^4.1.0',
      postcss: '^8.4.0',
    })
    const vanilla = buildMinimalPackageJson({ ...config, cssFramework: 'vanilla' }, versions)
    expect(Object.keys(vanilla.devDependencies)).not.toContain('unocss')
    expect(Object.keys(vanilla.devDependencies)).not.toContain('tailwindcss')
  })

  it('pins current @wordpress majors', () => {
    const pkg = buildMinimalPackageJson(config, { cliVersion: '2.4.2', templateDependencies: {} })
    expect(pkg.dependencies['@wordpress/block-editor']).toBe('^20.3.0')
    expect(pkg.dependencies['@wordpress/components']).toBe('^45.2.0')
  })
})

describe('pnpm-workspace.yaml for scaffolded themes', () => {
  const templatesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../templates')

  it('approves the build scripts pnpm 10+ would otherwise skip or fail on', () => {
    const yaml = buildPnpmWorkspaceYaml()
    expect(yaml).toContain("packages:\n  - '.'\n")
    for (const dep of ["'@parcel/watcher'", 'better-sqlite3', 'esbuild', 'sharp']) {
      expect(yaml).toContain(`  ${dep}: true\n`)
      expect(yaml).toContain(`  - ${dep}\n`)
    }
    // Denied, not just left out: pnpm 11+ fails on any build it has no answer for.
    expect(yaml).toContain('  cpu-features: false\n')
    expect(yaml).toContain('  ssh2: false\n')
  })

  it.each(['basic-theme', 'advanced-theme', 'store-theme'])(
    'the %s template ships the same file as the minimal template',
    (dir) => {
      const file = path.join(templatesDir, dir, 'pnpm-workspace.yaml')
      expect(fs.readFileSync(file, 'utf8')).toBe(buildPnpmWorkspaceYaml())
    }
  )
})
