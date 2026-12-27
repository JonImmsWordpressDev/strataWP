import chalk from 'chalk'
import ora from 'ora'
import { execa } from 'execa'
import fs from 'fs-extra'
import path from 'path'
import crypto from 'crypto'
import AdmZip from 'adm-zip'
import { CORE_AUTOLOADER_PHP, CORE_PACKAGE, requiresCore, usesCore } from '../utils/core-package.js'
import { isAgentFile } from '../utils/file-filter.js'
import { runTokens } from '../tokens/files.js'
import { CONTRAST_OPT_OUT, contrastFailures, contrastMode } from '../tokens/checks.js'
import type { TokenDiagnostic } from '../tokens/dtcg.js'

export interface BundleOptions {
  out?: string
  zip?: boolean
  build?: boolean
}

export interface BundleFile {
  path: string
  size: number
  sha256: string
}

export interface BundleManifest {
  theme: string
  version: string | null
  createdAt: string
  files: BundleFile[]
}

export interface BundleResult {
  slug: string
  themeOut: string
  manifestPath: string
  zipPath: string | null
  files: BundleFile[]
  skippedVendor: string[]
}

/** Root files WordPress reads directly. Any root `*.php` is included as well. */
const ROOT_FILES = new Set([
  'style.css',
  'theme.json',
  'screenshot.png',
  'screenshot.jpg',
  'screenshot.jpeg',
  'screenshot.gif',
  'screenshot.webp',
  'readme.txt',
])

/** Top-level directories copied whole (minus the global exclusions). */
const ROOT_DIRS = new Set([
  'inc',
  'templates',
  'parts',
  'patterns',
  'styles',
  'assets',
  'languages',
  'dist',
])

/** Core files the theme needs at runtime: the Composer-free autoloader and the classes. */
const CORE_PREFIX = 'vendor/stratawp/core/'
const CORE_ROOT_FILES = new Set(['autoload.php', 'composer.json', 'README.md', 'LICENSE'])

const TEST_SEGMENTS = new Set(['__tests__', 'node_modules'])
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/

/**
 * Decide whether a theme-relative path (forward slashes) belongs in the
 * production bundle. Dotfiles and dot-directories are left out everywhere
 * except `dist/.vite/`, which holds the manifest core enqueues from.
 */
export function shouldBundle(relPath: string): boolean {
  const rel = relPath.replace(/\\/g, '/').replace(/^\.\//, '')
  if (!rel || rel.startsWith('../')) return false

  const segments = rel.split('/')
  const file = segments[segments.length - 1]

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]
    if (TEST_SEGMENTS.has(segment)) return false
    if (segment.startsWith('.')) {
      const isViteManifestDir = i === 1 && segments[0] === 'dist' && segment === '.vite'
      if (!isViteManifestDir) return false
    }
  }

  if (file.endsWith('.map') || TEST_FILE.test(file) || isAgentFile(rel)) return false

  if (segments.length === 1) {
    return ROOT_FILES.has(file) || file.endsWith('.php')
  }

  if (rel.startsWith(CORE_PREFIX)) {
    const coreRel = rel.slice(CORE_PREFIX.length)
    return CORE_ROOT_FILES.has(coreRel) || coreRel.startsWith('src/')
  }

  return ROOT_DIRS.has(segments[0])
}

/** Theme slug: style.css `Text Domain`, falling back to the folder name. */
export function themeSlug(styleCss: string | null, dirName: string): string {
  const match = styleCss?.match(/^[ \t/*#@]*Text Domain:\s*(.+)$/im)
  const slug = match?.[1].trim()
  return slug && /^[a-z0-9-_]+$/i.test(slug) ? slug : dirName
}

/** `Version:` header from style.css, or null. */
export function themeVersion(styleCss: string | null): string | null {
  const match = styleCss?.match(/^[ \t/*#@]*Version:\s*(.+)$/im)
  return match?.[1].trim() || null
}

export function sha256(content: Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex')
}

/** Manifest for a list of files, sorted by path so the output is stable. */
export function buildManifest(
  theme: string,
  version: string | null,
  files: BundleFile[],
  createdAt: string = new Date().toISOString()
): BundleManifest {
  return {
    theme,
    version,
    createdAt,
    files: [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
  }
}

/**
 * Packages in vendor/ other than stratawp/core. They are not bundled, so a
 * theme that relies on them should know. Packages from `require-dev` (the PHP
 * linter) have no place on a site, so they are left out of the list.
 */
export async function otherVendorPackages(themeDir: string): Promise<string[]> {
  const vendor = path.join(themeDir, 'vendor')
  if (!(await fs.pathExists(vendor))) return []

  const installed = await fs
    .readJson(path.join(vendor, 'composer/installed.json'))
    .catch(() => null)
  const devOnly = new Set<string>(installed?.['dev-package-names'] ?? [])

  const found: string[] = []
  for (const vendorName of await fs.readdir(vendor)) {
    if (vendorName === 'composer' || vendorName === 'bin' || vendorName.startsWith('.')) continue
    const vendorPath = path.join(vendor, vendorName)
    if (!(await fs.stat(vendorPath)).isDirectory()) continue
    for (const pkg of await fs.readdir(vendorPath)) {
      const name = `${vendorName}/${pkg}`
      if (name !== 'stratawp/core' && !devOnly.has(name)) found.push(name)
    }
  }
  return found.sort()
}

/** Walk the theme and return the theme-relative paths to bundle. Follows the core symlink a Composer path repository creates. */
export async function collectBundleFiles(themeDir: string): Promise<string[]> {
  const results: string[] = []

  async function walk(dir: string, rel: string): Promise<void> {
    for (const entry of await fs.readdir(dir)) {
      const childRel = rel ? `${rel}/${entry}` : entry
      const full = path.join(dir, entry)
      const stat = await fs.stat(full).catch(() => null)
      if (!stat) continue

      if (stat.isDirectory()) {
        if (mayContainBundled(childRel)) await walk(full, childRel)
      } else if (stat.isFile() && shouldBundle(childRel)) {
        results.push(childRel)
      }
    }
  }

  await walk(themeDir, '')

  // Ship only the blocks the last build registered, so a block deleted from
  // src/blocks never ships, even from a dist/ an older build left behind.
  const registration = await fs
    .readFile(path.join(themeDir, 'inc', 'blocks-generated.php'), 'utf8')
    .catch(() => null)
  const registered = registration === null ? null : registeredBlockNames(registration)
  const kept = registered
    ? results.filter((rel) => {
        const match = /^dist\/blocks\/([^/]+)\//.exec(rel)
        return !match || registered.has(match[1])
      })
    : results

  return kept.sort()
}

/**
 * Block folder names listed in a data-format `inc/blocks-generated.php`
 * (`return array( 'hero', 'cta' );`). Returns null for anything else, such as
 * the old function-declaring format, so the caller keeps every block.
 */
export function registeredBlockNames(php: string): Set<string> | null {
  const match = /^\s*return\s+array\s*\(([^)]*)\)\s*;\s*$/m.exec(php)
  if (!match) return null
  const body = match[1].trim()
  if (body === '') return new Set()
  const names = body.split(',').map((item) => /^\s*'([^'\\]*)'\s*$/.exec(item)?.[1])
  if (names.some((name) => name === undefined)) return null
  return new Set(names as string[])
}

/** Prune the walk: only descend into directories that can hold bundled files. */
function mayContainBundled(relDir: string): boolean {
  const segments = relDir.split('/')
  if (segments[0] === 'vendor') {
    const wanted = ['vendor', 'stratawp', 'core', 'src']
    return segments.every((s, i) => i >= wanted.length || s === wanted[i])
  }
  return shouldBundle(`${relDir}/index.php`)
}

/**
 * Whether the theme requires stratawp/core in composer.json but core is not
 * in vendor/ yet (a fresh clone: vendor/ is not committed). `stratawp bundle`
 * then runs `composer install` before bundling.
 */
export async function coreInstallNeeded(themeDir: string): Promise<boolean> {
  if (await fs.pathExists(path.join(themeDir, CORE_PREFIX, 'src', 'Theme.php'))) return false
  const composerJson = await fs.readJson(path.join(themeDir, 'composer.json')).catch(() => null)
  return requiresCore(composerJson)
}

/** Copy the bundled files to `<outDir>/<slug>/`, write the manifest and optionally zip. */
export async function createBundle(
  themeDir: string,
  outDir: string,
  options: { zip?: boolean } = {}
): Promise<BundleResult> {
  const themeRoot = path.resolve(themeDir)
  const outRoot = path.resolve(outDir)

  const outRel = path.relative(themeRoot, outRoot).replace(/\\/g, '/')
  if (
    outRel === '' ||
    (!outRel.startsWith('..') && !path.isAbsolute(outRel) && shouldBundle(`${outRel}/index.php`))
  ) {
    throw new Error(`--out must not be the theme folder or a folder that gets bundled (${outDir})`)
  }

  const stylePath = path.join(themeRoot, 'style.css')
  if (!(await fs.pathExists(stylePath))) {
    throw new Error(`No style.css in ${themeRoot}: run bundle from a theme folder`)
  }
  const styleCss = await fs.readFile(stylePath, 'utf8')
  const slug = themeSlug(styleCss, path.basename(themeRoot))

  if (!(await fs.pathExists(path.join(themeRoot, 'dist', '.vite', 'manifest.json')))) {
    throw new Error('dist/.vite/manifest.json is missing: build the theme first')
  }
  const coreDir = path.join(themeRoot, CORE_PREFIX)
  const hasCore = (await fs.pathExists(coreDir)) || usesCore(themeRoot)
  if (hasCore && !(await fs.pathExists(path.join(coreDir, 'src', 'Theme.php')))) {
    throw new Error(
      `${CORE_PREFIX} is missing: the theme needs StrataWP core vendored (run composer install, or copy packages/core)`
    )
  }

  const relPaths = await collectBundleFiles(themeRoot)
  const themeOut = path.join(outRoot, slug)
  await fs.remove(themeOut)

  const files: BundleFile[] = []
  const addFile = async (rel: string, content: Buffer) => {
    const dest = path.join(themeOut, rel)
    await fs.ensureDir(path.dirname(dest))
    await fs.writeFile(dest, content)
    files.push({ path: rel, size: content.length, sha256: sha256(content) })
  }
  for (const rel of relPaths) {
    await addFile(rel, await fs.readFile(path.join(themeRoot, rel)))
  }

  // The bundle loads core without Composer (vendor/autoload.php is never
  // bundled), so it needs core's own autoloader. Composer installs of core
  // v2.5.0 and earlier have none: write the one this CLI carries.
  const coreAutoloader = `${CORE_PREFIX}autoload.php`
  if (hasCore && !relPaths.includes(coreAutoloader)) {
    await addFile(coreAutoloader, Buffer.from(CORE_AUTOLOADER_PHP))
  }

  const manifest = buildManifest(slug, themeVersion(styleCss), files)
  const manifestPath = path.join(outRoot, 'bundle-manifest.json')
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')

  let zipPath: string | null = null
  if (options.zip) {
    zipPath = path.join(outRoot, `${slug}.zip`)
    const zip = new AdmZip()
    zip.addLocalFolder(themeOut, slug)
    await fs.remove(zipPath)
    zip.writeZip(zipPath)
  }

  return {
    slug,
    themeOut,
    manifestPath,
    zipPath,
    files: manifest.files,
    skippedVendor: await otherVendorPackages(themeRoot),
  }
}

export interface BundleContrastResult {
  /** Contrast pairs below WCAG AA (declared in tokens/ or implied by theme.json styles). */
  failures: TokenDiagnostic[]
  /** True when the failures stop the bundle (always, unless STRATAWP_CONTRAST=warn). */
  blocking: boolean
}

/**
 * The contrast gate for a theme with design tokens: checks the token palette's declared
 * pairs and the pairs theme.json `styles` implies, writing nothing. Themes without a
 * `tokens/` folder are not checked. Throws when theme.json is missing or not JSON.
 */
export function bundleContrastCheck(
  themeDir: string,
  env: NodeJS.ProcessEnv = process.env
): BundleContrastResult {
  if (!fs.existsSync(path.join(themeDir, 'tokens'))) return { failures: [], blocking: false }
  const result = runTokens({ themeDir, check: true })
  const failures = contrastFailures(result.diagnostics)
  return {
    failures,
    blocking: failures.length > 0 && contrastMode(env, { enforce: true }) === 'error',
  }
}

export async function bundleCommand(options: BundleOptions): Promise<void> {
  const themeDir = process.cwd()
  const outDir = path.resolve(themeDir, options.out || 'bundle')

  console.log(chalk.bold.cyan('📦 Bundling theme for production\n'))

  try {
    const contrast = bundleContrastCheck(themeDir)
    for (const failure of contrast.failures) {
      const line = `${contrast.blocking ? '✖' : '⚠'} tokens: ${failure.message}`
      console.error(contrast.blocking ? chalk.red(line) : chalk.yellow(line))
    }
    if (contrast.blocking) {
      console.error(chalk.red(CONTRAST_OPT_OUT))
      process.exit(1)
    }
  } catch (error) {
    console.error(chalk.red(`✖ ${error instanceof Error ? error.message : String(error)}`))
    process.exit(1)
  }

  if (options.build !== false) {
    const spinner = ora('Running pnpm build').start()
    try {
      await execa('pnpm', ['build'], { cwd: themeDir, stdio: 'inherit' })
      spinner.succeed(chalk.green('Build complete'))
    } catch (error) {
      spinner.fail(chalk.red('Build failed'))
      console.error(error instanceof Error ? error.message : error)
      process.exit(1)
    }
  }

  if (await coreInstallNeeded(themeDir)) {
    const spinner = ora(`Installing ${CORE_PACKAGE} with composer install`).start()
    try {
      await execa('composer', ['install', '--no-interaction', '--no-progress'], {
        cwd: themeDir,
        stdio: 'inherit',
      })
      spinner.succeed(chalk.green(`${CORE_PACKAGE} installed`))
    } catch (error) {
      spinner.fail(chalk.red(`composer install failed: ${CORE_PACKAGE} is not in vendor/`))
      console.error(error instanceof Error ? error.message : error)
      process.exit(1)
    }
  }

  try {
    const result = await createBundle(themeDir, outDir, { zip: options.zip })
    const bytes = result.files.reduce((sum, f) => sum + f.size, 0)
    const show = (p: string) => {
      const rel = path.relative(themeDir, p)
      return rel.startsWith('..') || path.isAbsolute(rel) ? p : rel
    }

    console.log(chalk.green(`✓ ${result.files.length} files (${(bytes / 1024).toFixed(1)} KB)`))
    console.log(chalk.cyan('  Theme:    ') + show(result.themeOut))
    console.log(chalk.cyan('  Manifest: ') + show(result.manifestPath))
    if (result.zipPath) {
      console.log(chalk.cyan('  Zip:      ') + show(result.zipPath))
    }
    if (result.skippedVendor.length > 0) {
      console.log()
      console.log(
        chalk.yellow(
          `⚠ Not bundled: ${result.skippedVendor.join(', ')}. Only vendor/stratawp/core is included; ship other Composer packages another way.`
        )
      )
    }
    console.log()
  } catch (error) {
    console.error(chalk.red(`✖ ${error instanceof Error ? error.message : String(error)}`))
    process.exit(1)
  }
}
