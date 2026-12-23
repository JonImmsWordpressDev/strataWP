/**
 * How themes get StrataWP core (issue #159).
 *
 * Scaffolded themes require the `stratawp/core` Composer package, which
 * `.github/workflows/release-core.yml` publishes to a read-only mirror on every
 * `v*` tag. They also keep the vendored copy in vendor/stratawp/core with its
 * Composer-free autoloader, so a theme boots before (or without) `composer install`.
 */
import { readFileSync } from 'fs'
import { join } from 'path'

/** Composer package name of StrataWP core. */
export const CORE_PACKAGE = 'stratawp/core'

/**
 * Fallback constraint for a theme with no vendored core to read a version
 * from. Scaffolds normally get coreConstraintFor() of the vendored Theme::VERSION.
 */
export const CORE_CONSTRAINT = '^3.0'

/** Where a scaffolded theme keeps its vendored core's Theme class. */
export const VENDORED_THEME_PHP = 'vendor/stratawp/core/src/Theme.php'

/** Theme::VERSION from the source of core's Theme.php, or null when it has none. */
export function parseCoreVersion(themePhp: string): string | null {
  const match = themePhp.match(/const\s+VERSION\s*=\s*'(\d+\.\d+\.\d+[^']*)'/)
  return match ? match[1] : null
}

/**
 * The constraint that keeps `composer install` on the vendored core's minor
 * line: `~X.Y.0` for core X.Y.Z, so Composer never pulls a newer minor than
 * the copy the theme shipped with. Null for a version it cannot read.
 */
export function coreConstraintFor(version: string): string | null {
  const match = version.match(/^(\d+)\.(\d+)\.\d+/)
  return match ? `~${match[1]}.${match[2]}.0` : null
}

/** Read-only mirror of packages/core that release-core.yml publishes to. */
export const CORE_MIRROR_URL = 'https://github.com/JonImmsWordpressDev/stratawp-core'

/**
 * Whether Packagist serves `stratawp/core`. It does: the mirror is registered
 * at https://packagist.org/packages/stratawp/core, and a webhook on the mirror
 * updates it on every tag. While this was false, scaffolded themes got a `vcs`
 * repository entry for the mirror; requireCore now drops that entry.
 */
export const CORE_ON_PACKAGIST = true

/** The vcs repository entry that points Composer at the mirror. */
export const CORE_VCS_REPOSITORY = { type: 'vcs', url: CORE_MIRROR_URL } as const

interface ComposerRepository {
  type?: string
  url?: string
}

export interface ComposerJson {
  require?: Record<string, string>
  repositories?: unknown
  [key: string]: unknown
}

/**
 * Point a scaffolded theme's composer.json at the published core: require
 * `stratawp/core`, drop path repositories (they point back into the StrataWP
 * monorepo), and drop a vcs repository for the mirror, which Packagist makes
 * unnecessary (with `onPackagist: false`, add it instead). Returns a new object; the input is not changed.
 */
export function requireCore(
  composerJson: ComposerJson,
  options: { onPackagist?: boolean; constraint?: string } = {}
): ComposerJson {
  const onPackagist = options.onPackagist ?? CORE_ON_PACKAGIST
  const constraint = options.constraint ?? CORE_CONSTRAINT
  const result: ComposerJson = { ...composerJson }

  // Keep require's key order and put core right after php.
  const require: Record<string, string> = {}
  for (const [name, range] of Object.entries(composerJson.require ?? {})) {
    if (name === CORE_PACKAGE) continue
    require[name] = range
    if (name === 'php') require[CORE_PACKAGE] = constraint
  }
  if (!(CORE_PACKAGE in require)) require[CORE_PACKAGE] = constraint
  result.require = require

  const repositories = (
    Array.isArray(composerJson.repositories) ? composerJson.repositories : []
  ).filter((repo: ComposerRepository) => repo?.type !== 'path' && !isMirror(repo))
  if (!onPackagist) repositories.push({ ...CORE_VCS_REPOSITORY })
  if (repositories.length > 0) {
    result.repositories = repositories
  } else {
    delete result.repositories
  }

  return result
}

function isMirror(repo: ComposerRepository): boolean {
  return typeof repo?.url === 'string' && repo.url.replace(/(\.git)?\/?$/, '') === CORE_MIRROR_URL
}

/** Whether a composer.json requires StrataWP core. */
export function requiresCore(composerJson: ComposerJson | null | undefined): boolean {
  return typeof composerJson?.require?.[CORE_PACKAGE] === 'string'
}

/**
 * packages/core/autoload.php, the Composer-free autoloader. `stratawp bundle`
 * writes it into the bundle when the core Composer installed has none (core
 * v2.5.0 and earlier). A test keeps it identical to packages/core/autoload.php.
 */
export const CORE_AUTOLOADER_PHP =
  "<?php\n/**\n * Composer-free autoloader for StrataWP core.\n *\n * Themes scaffolded by the StrataWP CLI ship core inside the theme at\n * vendor/stratawp/core and require this file from functions.php, so they\n * boot without running Composer. A Composer autoloader, when present, can\n * load the same classes; registering both is harmless.\n *\n * @package StrataWP\n */\n\nif ( ! function_exists( 'stratawp_autoload_psr4' ) ) {\n\t/**\n\t * Register a PSR-4 autoloader for one namespace prefix.\n\t *\n\t * @param string $prefix   Namespace prefix with a trailing backslash, e.g. 'StrataWP\\\\'.\n\t * @param string $base_dir Directory that holds the prefix's classes.\n\t */\n\tfunction stratawp_autoload_psr4( string $prefix, string $base_dir ): void {\n\t\t$base_dir = rtrim( $base_dir, '/\\\\' ) . '/';\n\t\tspl_autoload_register(\n\t\t\tstatic function ( string $class_name ) use ( $prefix, $base_dir ): void {\n\t\t\t\tif ( 0 !== strncmp( $class_name, $prefix, strlen( $prefix ) ) ) {\n\t\t\t\t\treturn;\n\t\t\t\t}\n\t\t\t\t$file = $base_dir . str_replace( '\\\\', '/', substr( $class_name, strlen( $prefix ) ) ) . '.php';\n\t\t\t\tif ( is_readable( $file ) ) {\n\t\t\t\t\trequire_once $file;\n\t\t\t\t}\n\t\t\t}\n\t\t);\n\t}\n}\n\nstratawp_autoload_psr4( 'StrataWP\\\\', __DIR__ . '/src/' );\n"

/**
 * Whether a theme runs on StrataWP core. The minimal template does not: nothing
 * in composer.json or functions.php names it. A folder without functions.php
 * counts as using core, so a wrong folder is still reported.
 */
export function usesCore(themeDir: string): boolean {
  const read = (file: string): string | null => {
    try {
      return readFileSync(join(themeDir, file), 'utf8')
    } catch {
      return null
    }
  }
  const functionsPhp = read('functions.php')
  if (functionsPhp === null || /StrataWP\\|stratawp\/core/.test(functionsPhp)) return true
  try {
    return requiresCore(JSON.parse(read('composer.json') ?? 'null'))
  } catch {
    return false
  }
}
