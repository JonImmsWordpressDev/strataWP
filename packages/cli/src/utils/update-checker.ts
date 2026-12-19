/**
 * Update Checker Utilities
 *
 * Provides npm registry fetching, version comparison, and caching
 * for checking @stratawp/* package updates.
 */

import fs from 'fs-extra'
import path from 'path'
import os from 'os'
import semver from 'semver'

const CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour
const STRATAWP_SCOPE = '@stratawp/'
const REGISTRY_URL = 'https://registry.npmjs.org'

export type DependencySection = 'dependencies' | 'devDependencies'

export interface PackageVersion {
  name: string
  /** The installed version, or the lowest version the range allows when nothing is installed. */
  current: string
  latest: string
  hasUpdate: boolean
  /** The range in package.json, for example `^0.6.0`. */
  range?: string
  section?: DependencySection
}

export interface UpdateCheckResult {
  packages: PackageVersion[]
  hasUpdates: boolean
  updatesCount: number
  checkedAt: string
}

interface CacheEntry {
  version: string
  fetchedAt: number
}

interface UpdateCache {
  packages: Record<string, CacheEntry>
  lastCheck: number
}

/**
 * Fetch the latest version of a package from npm registry
 */
export async function fetchLatestVersion(packageName: string): Promise<string | null> {
  try {
    const encodedName = packageName.replace('/', '%2F')
    const url = `${REGISTRY_URL}/${encodedName}`

    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
      },
    })

    if (!response.ok) {
      return null
    }

    const data = await response.json()
    return data['dist-tags']?.latest || null
  } catch (error) {
    return null
  }
}

/**
 * Get the cache file path
 */
function getCachePath(): string {
  return path.join(os.homedir(), '.stratawp', 'update-cache.json')
}

/**
 * Load the update cache from disk
 */
export function loadCache(): UpdateCache | null {
  try {
    const cachePath = getCachePath()
    if (!fs.existsSync(cachePath)) {
      return null
    }

    const cacheContent = fs.readFileSync(cachePath, 'utf-8')
    return JSON.parse(cacheContent) as UpdateCache
  } catch (error) {
    return null
  }
}

/**
 * Save the update cache to disk
 */
export function saveCache(cache: UpdateCache): void {
  try {
    const cachePath = getCachePath()
    fs.ensureDirSync(path.dirname(cachePath))
    fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2))
  } catch (error) {
    // Ignore cache write errors
  }
}

/**
 * Check if a cached version is still valid (within TTL)
 */
function isCacheValid(entry: CacheEntry): boolean {
  return Date.now() - entry.fetchedAt < CACHE_TTL_MS
}

/**
 * Get latest version for a package, using cache if valid
 */
async function getLatestVersionWithCache(
  packageName: string,
  cache: UpdateCache | null
): Promise<{ version: string | null; fromCache: boolean }> {
  // Check cache first
  if (cache?.packages[packageName] && isCacheValid(cache.packages[packageName])) {
    return {
      version: cache.packages[packageName].version,
      fromCache: true,
    }
  }

  // Fetch from registry
  const version = await fetchLatestVersion(packageName)
  return { version, fromCache: false }
}

/**
 * Read installed @stratawp/* packages from package.json
 */
export async function readInstalledPackages(
  packageJsonPath?: string
): Promise<Record<string, string>> {
  const pkgPath = packageJsonPath || path.join(process.cwd(), 'package.json')

  if (!(await fs.pathExists(pkgPath))) {
    return {}
  }

  try {
    const packageJson = await fs.readJson(pkgPath)
    const installed: Record<string, string> = {}

    // Check dependencies
    if (packageJson.dependencies) {
      for (const [name, version] of Object.entries(packageJson.dependencies)) {
        if (name.startsWith(STRATAWP_SCOPE) && typeof version === 'string') {
          // Clean up version string (remove ^, ~, etc.)
          installed[name] = version.replace(/^[\^~>=<]+/, '')
        }
      }
    }

    // Check devDependencies
    if (packageJson.devDependencies) {
      for (const [name, version] of Object.entries(packageJson.devDependencies)) {
        if (name.startsWith(STRATAWP_SCOPE) && typeof version === 'string') {
          installed[name] = version.replace(/^[\^~>=<]+/, '')
        }
      }
    }

    return installed
  } catch (error) {
    return {}
  }
}

/** A range that npm resolves from the registry (not `workspace:`, `file:`, a git URL or an alias). */
export function isRegistryRange(range: string): boolean {
  return semver.validRange(range) !== null
}

/** The version of a package installed in `<cwd>/node_modules`, or null when it is not installed. */
export function installedVersion(name: string, cwd: string = process.cwd()): string | null {
  try {
    const pkg = fs.readJsonSync(path.join(cwd, 'node_modules', name, 'package.json'))
    return typeof pkg.version === 'string' && semver.valid(pkg.version) ? pkg.version : null
  } catch {
    return null
  }
}

/** The @stratawp/* packages a package.json depends on, with their range and section. */
export async function readStratawpDependencies(
  packageJsonPath: string
): Promise<{ name: string; range: string; section: DependencySection }[]> {
  if (!(await fs.pathExists(packageJsonPath))) {
    return []
  }
  try {
    const packageJson = await fs.readJson(packageJsonPath)
    const found = new Map<string, { name: string; range: string; section: DependencySection }>()
    for (const section of ['dependencies', 'devDependencies'] as const) {
      for (const [name, range] of Object.entries(packageJson[section] ?? {})) {
        if (name.startsWith(STRATAWP_SCOPE) && typeof range === 'string') {
          found.set(name, { name, range, section })
        }
      }
    }
    return [...found.values()]
  } catch {
    return []
  }
}

/**
 * Check all @stratawp/* packages for updates.
 *
 * `current` is the installed version (falling back to the lowest version the range allows),
 * and an update is offered whenever the registry's latest is newer, including across 0.x
 * minors and majors, which a caret range never crosses on its own.
 */
export async function checkPackageUpdates(packageJsonPath?: string): Promise<UpdateCheckResult> {
  const pkgPath = packageJsonPath || path.join(process.cwd(), 'package.json')
  const dependencies = await readStratawpDependencies(pkgPath)

  if (dependencies.length === 0) {
    return {
      packages: [],
      hasUpdates: false,
      updatesCount: 0,
      checkedAt: new Date().toISOString(),
    }
  }

  const cache = loadCache()
  const newCache: UpdateCache = {
    packages: cache?.packages || {},
    lastCheck: Date.now(),
  }

  const cwd = path.dirname(pkgPath)
  const packages: PackageVersion[] = await Promise.all(
    dependencies.map(async ({ name, range, section }) => {
      if (!isRegistryRange(range)) {
        // workspace:, file:, link: or git dependencies are not updated from npm.
        return { name, current: range, latest: range, hasUpdate: false, range, section }
      }

      const current = installedVersion(name, cwd) ?? semver.minVersion(range)?.version ?? range
      const { version: latest, fromCache } = await getLatestVersionWithCache(name, cache)

      if (!fromCache && latest) {
        newCache.packages[name] = {
          version: latest,
          fetchedAt: Date.now(),
        }
      }

      if (!latest || !semver.valid(latest) || !semver.valid(current)) {
        return { name, current, latest: latest ?? current, hasUpdate: false, range, section }
      }

      return { name, current, latest, hasUpdate: semver.lt(current, latest), range, section }
    })
  )

  saveCache(newCache)

  const updatesCount = packages.filter((p) => p.hasUpdate).length

  return {
    packages,
    hasUpdates: updatesCount > 0,
    updatesCount,
    checkedAt: new Date().toISOString(),
  }
}

/**
 * The `pnpm add` invocations that move each package to `^<latest>`, rewriting its range in
 * package.json in the section it is already in.
 */
export function updateCommands(packages: PackageVersion[]): string[][] {
  const commands: string[][] = []
  for (const section of ['dependencies', 'devDependencies'] as const) {
    const specs = packages
      .filter((p) => (p.section ?? 'dependencies') === section)
      .map((p) => `${p.name}@^${p.latest}`)
    if (specs.length > 0) {
      commands.push(section === 'devDependencies' ? ['add', '-D', ...specs] : ['add', ...specs])
    }
  }
  return commands
}

export interface UpdateOutcome {
  name: string
  before: string
  after: string | null
  expected: string
  ok: boolean
}

/**
 * Compare what is installed after an update with what it set out to install. A package is
 * updated when the installed version is at least the latest the check reported.
 */
export function updateOutcomes(
  packages: PackageVersion[],
  installedAfter: Record<string, string | null>
): UpdateOutcome[] {
  return packages.map((p) => {
    const after = installedAfter[p.name] ?? null
    const ok = after !== null && semver.valid(after) !== null && semver.gte(after, p.latest)
    return { name: p.name, before: p.current, after, expected: p.latest, ok }
  })
}

/**
 * Clear the update cache
 */
export async function clearCache(): Promise<void> {
  const cachePath = getCachePath()
  if (await fs.pathExists(cachePath)) {
    await fs.remove(cachePath)
  }
}

/**
 * Format package version info for display
 */
export function formatVersionStatus(pkg: PackageVersion): string {
  if (pkg.hasUpdate) {
    return 'Update available'
  }
  return 'Up to date'
}
