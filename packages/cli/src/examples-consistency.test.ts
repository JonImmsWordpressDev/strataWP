import { describe, it, expect } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'
import { detectTheme } from '@stratawp/theme-review'
import { SKIP_DIRS } from './utils/theme-tokens.js'
import { THEME_DIRS } from './test-utils/scss'

/**
 * Lint for the advanced and store example themes.
 *
 * The examples were copied from the basic theme. Any residue of its
 * namespace, PHP prefix or text domain makes the theme checker report a
 * pattern-slug namespace that differs from the declared text domain, and
 * strings that can never load translations.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const examplesDir = path.join(__dirname, '..', '..', '..', 'examples')

const EXAMPLES = {
  'advanced-theme': 'strata-advanced',
  'store-theme': 'strata-store',
} as const

const BASIC_TOKENS = ['strata-basic', 'strata_basic', 'StrataBasic']

const TEXT_EXTENSIONS = new Set([
  '.php',
  '.css',
  '.scss',
  '.json',
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.cts',
  '.html',
  '.md',
  '.txt',
])

function listTextFiles(dir: string): string[] {
  const results: string[] = []
  if (!fs.existsSync(dir)) return results
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        results.push(...listTextFiles(fullPath))
      }
    } else if (TEXT_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(fullPath)
    }
  }
  return results
}

describe.each(Object.entries(EXAMPLES))('%s example', (exampleName, ownToken) => {
  const examplePath = path.join(examplesDir, exampleName)

  it('declares its own token as the Text Domain in style.css', () => {
    const styleCss = fs.readFileSync(path.join(examplePath, 'style.css'), 'utf-8')
    expect(styleCss.match(/^Text Domain:\s*(.+)$/m)?.[1].trim()).toBe(ownToken)
  })

  it('carries no trace of the basic theme namespace', () => {
    const offenders: string[] = []
    for (const file of listTextFiles(examplePath)) {
      const content = fs.readFileSync(file, 'utf-8')
      for (const token of BASIC_TOKENS) {
        if (content.includes(token)) {
          offenders.push(`${path.relative(examplePath, file)}: ${token}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it("passes no 'frost' text domain in PHP", () => {
    const offenders: string[] = []
    for (const file of listTextFiles(examplePath)) {
      if (path.extname(file) !== '.php') continue
      if (/,\s*'frost'\s*\)/.test(fs.readFileSync(file, 'utf-8'))) {
        offenders.push(path.relative(examplePath, file))
      }
    }
    expect(offenders).toEqual([])
  })

  it('references only pattern slugs it registers (wp:pattern refs resolve)', () => {
    const registered = new Set<string>()
    for (const file of listTextFiles(path.join(examplePath, 'patterns'))) {
      const match = fs.readFileSync(file, 'utf-8').match(/^\s*\*\s*Slug:\s*(.+)$/m)
      if (match) {
        registered.add(match[1].trim())
      }
    }

    const unresolved: string[] = []
    for (const dir of ['templates', 'parts', 'patterns']) {
      for (const file of listTextFiles(path.join(examplePath, dir))) {
        const content = fs.readFileSync(file, 'utf-8')
        for (const match of content.matchAll(/wp:pattern\s+\{"slug":"([^"]+)"/g)) {
          if (!registered.has(match[1])) {
            unresolved.push(`${path.relative(examplePath, file)}: ${match[1]}`)
          }
        }
      }
    }
    expect(unresolved).toEqual([])
  })
})

describe('all examples', () => {
  it('carries no trace of the forked-from theme in any example', () => {
    const offenders: string[] = []
    for (const exampleName of ['basic-theme', 'advanced-theme', 'store-theme']) {
      const examplePath = path.join(examplesDir, exampleName)
      // Tracked files only: generated folders (playwright-report, test-results) are not theme content.
      const tracked = execFileSync('git', ['ls-files', '-z', '.'], {
        cwd: examplePath,
        encoding: 'utf-8',
      })
        .split('\0')
        .filter(Boolean)
      for (const rel of tracked) {
        const file = path.join(examplePath, rel)
        if (!TEXT_EXTENSIONS.has(path.extname(file))) continue
        if (rel.split('/').some((part) => SKIP_DIRS.has(part))) continue
        if (!fs.existsSync(file)) continue
        if (/frost/i.test(fs.readFileSync(file, 'utf-8'))) {
          offenders.push(`${exampleName}/${rel}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})

describe.each(THEME_DIRS)('$label', ({ label, dir }) => {
  it(`${label} each bundled theme is detected as a block theme`, () => {
    expect(detectTheme(dir).themeType).toBe('block')
    for (const gone of [
      'header.php',
      'footer.php',
      'parts/content.php',
      'parts/content-none.php',
      'inc/Components/Customizer.php',
      'inc/Components/Navigation.php',
    ]) {
      expect(fs.existsSync(path.join(dir, gone)), `${label}/${gone}`).toBe(false)
    }
  })
})

describe('store theme WooCommerce integration', () => {
  const copies = [
    path.join(examplesDir, 'store-theme/inc/Components/WooCommerceIntegration.php'),
    path.join(
      __dirname,
      '..',
      'templates',
      'store-theme/inc/Components/WooCommerceIntegration.php'
    ),
  ]

  it('store theme registers no classic-only WooCommerce hooks', () => {
    // Kept on purpose: the archive-product template's product collection inherits the main
    // shop query, and WooCommerce 10.3.9 runs loop_shop_per_page (class-wc-query.php) and
    // loop_shop_columns (wc_get_default_products_per_row) for it.
    const classicOnly = [
      'woocommerce_product_related_products_args',
      'woocommerce_before_cart',
      'woocommerce_checkout_fields',
      'get_custom_woocommerce_css',
    ]
    for (const file of copies) {
      const source = fs.readFileSync(file, 'utf-8')
      for (const name of classicOnly) {
        expect(source, `${file} mentions ${name}`).not.toContain(name)
      }
      expect(source).toContain('woocommerce_product_thumbnails_columns')
    }
  })
})
