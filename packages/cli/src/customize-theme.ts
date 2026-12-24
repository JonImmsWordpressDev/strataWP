import fs from 'fs-extra'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { TEMPLATE_TOKENS, replaceThemeTokens } from './utils/theme-tokens.js'
import type { SiteType } from './utils/headless.js'
import { authorOrPlaceholder, contributorSlug } from './utils/author.js'
import {
  coreConstraintFor,
  parseCoreVersion,
  requireCore,
  VENDORED_THEME_PHP,
} from './utils/core-package.js'

export interface ThemeConfig {
  name: string
  slug: string
  description: string
  author: string
  /** Standard theme, or the theme as a CMS for a decoupled frontend. Defaults to standard. */
  siteType?: SiteType
  template: 'basic' | 'advanced' | 'store' | 'minimal'
  /** Only the minimal template uses this; the bundled templates ship their own styles. */
  cssFramework: 'vanilla' | 'tailwind' | 'unocss'
}

/**
 * Composer package name for a scaffolded theme: `<slug>/<slug>`, reduced to
 * the characters Composer accepts (lowercase letters, digits, `-`, `_`, `.`).
 */
export function composerPackageName(slug: string): string {
  const part =
    slug
      .toLowerCase()
      .replace(/[^a-z0-9_.-]+/g, '-')
      .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '') || 'theme'
  return `${part}/${part}`
}

export async function customizeTheme(themePath: string, config: ThemeConfig) {
  // The templates carry the framework author's own metadata, so every author
  // field is overwritten: with the given author, or a neutral placeholder.
  const author = authorOrPlaceholder(config.author)

  // Stamp the user's slug over the template's canonical token everywhere —
  // text domains, pattern slugs, block namespaces, PHP function prefixes.
  // WordPress only loads translations for the domain declared in style.css,
  // so any file left on the template token would be untranslatable (#31).
  const templateToken = TEMPLATE_TOKENS[config.template]
  if (templateToken && templateToken !== config.slug) {
    await replaceThemeTokens(themePath, templateToken, config.slug)
  }

  // Update style.css with user's theme info
  const styleCssPath = path.join(themePath, 'style.css')
  if (await fs.pathExists(styleCssPath)) {
    let styleContent = await fs.readFile(styleCssPath, 'utf-8')

    // Replace theme metadata
    styleContent = styleContent
      .replace(/Theme Name:.*$/m, () => `Theme Name: ${config.name}`)
      .replace(/Description:.*$/m, () => `Description: ${config.description}`)
      .replace(/Text Domain:.*$/m, () => `Text Domain: ${config.slug}`)
    // Never a bare `Author:` (the theme review warns about a missing Author).
    // The template's Author URI belongs to the template's author, so it goes.
    styleContent = styleContent
      .replace(/^Author:.*$/m, () => `Author: ${author}`)
      .replace(/^Author URI:.*\r?\n/m, '')

    await fs.writeFile(styleCssPath, styleContent)
  }

  // Keep the WordPress.org readme.txt in step with style.css. The template's
  // title and short description (the first paragraph after the header block)
  // are read from the file itself so no per-template strings are hardcoded.
  const wpReadmePath = path.join(themePath, 'readme.txt')
  if (await fs.pathExists(wpReadmePath)) {
    let wpReadme = await fs.readFile(wpReadmePath, 'utf-8')
    const templateName = wpReadme.match(/^=== (.+) ===$/m)?.[1]
    const shortDescription = wpReadme.match(/^Tags:.*\r?\n\r?\n(.+)$/m)?.[1]
    // WordPress.org usernames are ASCII; when nothing usable remains (empty or
    // non-ASCII author) a placeholder replaces the template's Contributors line.

    if (templateName) {
      wpReadme = wpReadme.split(templateName).join(config.name)
    }
    if (shortDescription) {
      wpReadme = wpReadme.replace(shortDescription, () => config.description)
    }
    wpReadme = wpReadme.replace(
      /^Contributors:.*$/m,
      () => `Contributors: ${contributorSlug(config.author)}`
    )

    await fs.writeFile(wpReadmePath, wpReadme)
  }

  // Update package.json with user's info
  const packageJsonPath = path.join(themePath, 'package.json')
  if (await fs.pathExists(packageJsonPath)) {
    const packageJson = await fs.readJson(packageJsonPath)
    packageJson.name = config.slug
    packageJson.description = config.description
    packageJson.author = author

    // Add StrataWP metadata for update tracking
    const __filename = fileURLToPath(import.meta.url)
    const __dirname = dirname(__filename)
    const cliPackageJson = await fs.readJson(path.join(__dirname, '..', 'package.json'))

    // Replace workspace: deps with the npm versions this CLI release was built
    // against — templateDependencies is stamped by scripts/sync-template-vendor.mjs
    // at pack time, so it can't drift the way a hardcoded pin did.
    for (const group of ['dependencies', 'devDependencies']) {
      const deps = packageJson[group]
      if (!deps) continue
      for (const [dep, range] of Object.entries(deps)) {
        if (typeof range === 'string' && range.startsWith('workspace:')) {
          deps[dep] = cliPackageJson.templateDependencies?.[dep] ?? 'latest'
        }
      }
    }
    // Pin the CLI that made the theme, so `pnpm stratawp` (and `npx stratawp`) runs
    // the same version on every machine and in CI, not whatever is installed globally.
    packageJson.devDependencies = {
      ...packageJson.devDependencies,
      '@stratawp/cli': cliPackageJson.version,
    }
    packageJson.devDependencies = Object.fromEntries(
      Object.entries(packageJson.devDependencies as Record<string, string>).sort(([a], [b]) =>
        a.localeCompare(b)
      )
    )
    packageJson.stratawp = {
      createdWith: cliPackageJson.version,
      template: config.template,
      createdAt: new Date().toISOString(),
    }

    await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 })
  }

  // Update composer.json. The theme ships StrataWP core in
  // vendor/stratawp/core and boots without Composer, and composer.json
  // requires the published stratawp/core so `composer install` and
  // `composer update stratawp/core` replace that copy with a release. Path
  // repositories point back into the StrataWP monorepo, so they are dropped,
  // and Composer finds stratawp/core on Packagist. The constraint follows the vendored core's minor
  // (`~X.Y.0`), so `composer install` never swaps in a newer minor than the
  // copy the theme shipped with.
  const composerJsonPath = path.join(themePath, 'composer.json')
  if (await fs.pathExists(composerJsonPath)) {
    const vendoredThemePhp = path.join(themePath, VENDORED_THEME_PHP)
    const vendoredVersion = (await fs.pathExists(vendoredThemePhp))
      ? parseCoreVersion(await fs.readFile(vendoredThemePhp, 'utf-8'))
      : null
    const constraint = vendoredVersion ? coreConstraintFor(vendoredVersion) : null
    const composerJson = requireCore(await fs.readJson(composerJsonPath), {
      constraint: constraint ?? undefined,
    })
    composerJson.name = composerPackageName(config.slug)
    composerJson.description = config.description
    await fs.writeJson(composerJsonPath, composerJson, { spaces: 2 })
  }

  // Update README.md
  const readmePath = path.join(themePath, 'README.md')
  if (await fs.pathExists(readmePath)) {
    let readmeContent = await fs.readFile(readmePath, 'utf-8')
    // The heading and the first paragraph introduce the template; introduce the new theme instead.
    readmeContent = readmeContent
      .replace(
        /^#\s+.*\r?\n\r?\n.+$/m,
        () =>
          `# ${config.name}\n\n${config.description ? `${config.description}\n\n` : ''}A block theme built with [StrataWP](https://github.com/JonImmsWordpressDev/strataWP).`
      )
      .replace(/^your-theme\/$/m, () => `${config.slug}/`)
    await fs.writeFile(readmePath, readmeContent)
  }

  // Update vite.config.ts namespace if it exists
  const viteConfigPath = path.join(themePath, 'vite.config.ts')
  if (await fs.pathExists(viteConfigPath)) {
    let viteConfig = await fs.readFile(viteConfigPath, 'utf-8')
    viteConfig = viteConfig.replace(
      /namespace:\s*['"][\w-]+['"]/,
      () => `namespace: '${config.slug}'`
    )
    await fs.writeFile(viteConfigPath, viteConfig)
  }
}
