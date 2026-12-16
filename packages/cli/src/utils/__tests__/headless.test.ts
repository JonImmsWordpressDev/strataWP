import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import os from 'os'
import { fileURLToPath } from 'url'
import {
  enableHeadlessComponent,
  enableTokenExport,
  frontendDirName,
  scaffoldHeadlessFrontend,
} from '../headless.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const templatesDir = path.join(__dirname, '..', '..', '..', 'templates')

describe('enableHeadlessComponent', () => {
  it.each(['basic-theme', 'advanced-theme'])(
    'adds Headless after Setup in the %s functions.php',
    async (template) => {
      const source = await fs.readFile(path.join(templatesDir, template, 'functions.php'), 'utf-8')
      const result = enableHeadlessComponent(source)
      expect(result).toMatch(/^(\t+)new Setup\(\),\n\1new \\StrataWP\\Components\\Headless\(\),$/m)
      expect(result.replace(/^\t+new \\StrataWP\\Components\\Headless\(\),\n/m, '')).toBe(source)
    }
  )

  it('leaves a theme that already has the component alone', () => {
    const source = "\tnew Setup(),\n\tnew \\StrataWP\\Components\\Headless( 'https://x.test' ),\n"
    expect(enableHeadlessComponent(source)).toBe(source)
  })

  it('throws when there is no Setup line to anchor on', () => {
    expect(() => enableHeadlessComponent('<?php\n')).toThrow(/new Setup\(\)/)
  })
})

describe('enableTokenExport', () => {
  it('turns on tokens in the advanced theme vite config', async () => {
    const source = await fs.readFile(
      path.join(templatesDir, 'advanced-theme', 'vite.config.ts'),
      'utf-8'
    )
    expect(enableTokenExport(source)).toContain(
      '    strataWP({\n      tokens: true,\n      blocks: {'
    )
  })

  it('keeps the basic theme vite config, whose token source also exports tokens', async () => {
    const source = await fs.readFile(
      path.join(templatesDir, 'basic-theme', 'vite.config.ts'),
      'utf-8'
    )
    expect(source).toContain('tokens: { source: true }')
    expect(enableTokenExport(source)).toBe(source)
  })

  it('keeps an existing tokens setting', () => {
    const source = "strataWP({\n  tokens: { outDir: 'tokens' },\n})"
    expect(enableTokenExport(source)).toBe(source)
  })
})

describe('frontendDirName', () => {
  it('puts the frontend next to the theme', () => {
    expect(frontendDirName('acme')).toBe('acme-frontend')
  })
})

describe('scaffoldHeadlessFrontend', () => {
  let root: string

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-headless-'))
  })

  afterEach(async () => {
    await fs.remove(root)
  })

  it('copies the Next.js starter and stamps names, paths and versions', async () => {
    const themePath = path.join(root, 'acme')
    const frontendPath = path.join(root, 'acme-frontend')

    await scaffoldHeadlessFrontend({
      slug: 'acme',
      name: "Acme's Site",
      themePath,
      frontendPath,
      templatesDir,
      templateDependencies: { '@stratawp/headless': '^0.8.0' },
    })

    const pkg = await fs.readJson(path.join(frontendPath, 'package.json'))
    expect(pkg.name).toBe('acme-frontend')
    expect(pkg.dependencies['@stratawp/headless']).toBe('^0.8.0')
    expect(JSON.stringify(pkg)).not.toContain('workspace:')

    expect(await fs.pathExists(path.join(frontendPath, '.gitignore'))).toBe(true)
    expect(await fs.pathExists(path.join(frontendPath, 'gitignore'))).toBe(false)

    for (const route of [
      'app/api/draft/route.ts',
      'app/api/revalidate/route.ts',
      'app/sitemap.ts',
    ]) {
      expect(await fs.pathExists(path.join(frontendPath, route))).toBe(true)
    }

    const tokens = await fs.readFile(path.join(frontendPath, 'scripts', 'sync-tokens.mjs'), 'utf-8')
    expect(tokens).toContain("process.env.STRATAWP_THEME_DIR ?? '../acme'")

    const layout = await fs.readFile(path.join(frontendPath, 'app', 'layout.tsx'), 'utf-8')
    expect(layout).toContain("default: 'Acme\\'s Site'")
    expect(layout).toContain("template: '%s | Acme\\'s Site'")
    expect(layout).not.toContain('StrataWP Headless')

    const readme = await fs.readFile(path.join(frontendPath, 'README.md'), 'utf-8')
    expect(readme.split('\n')[0]).toBe("# Acme's Site frontend")
  })
})
