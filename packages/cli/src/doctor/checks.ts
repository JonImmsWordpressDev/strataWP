import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Ajv from 'ajv'
import semver from 'semver'
import { CORE_PACKAGE, requiresCore, usesCore, type ComposerJson } from '../utils/core-package'

export type DoctorStatus = 'pass' | 'warn' | 'fail'

export interface DoctorResult {
  id: string
  title: string
  status: DoctorStatus
  message: string
}

export interface CommandResult {
  ok: boolean
  stdout: string
}

export interface DoctorEnv {
  /** The theme directory being checked. */
  themeDir: string
  homeDir: string
  /** process.versions.node */
  nodeVersion: string
  platform: NodeJS.Platform
  /** Runs a command without a shell; ok is false when it is missing or exits non-zero. */
  run: (command: string, args: string[]) => Promise<CommandResult>
}

/**
 * Used when the theme's package.json has no engines: the framework's own minimums.
 * A test keeps these equal to the monorepo root package.json `engines`.
 */
export const DEFAULT_ENGINES = { node: '>=22.12', pnpm: '>=12' }

const GLOBAL_DEPLOY_CONFIG = ['.stratawp', 'deploy-config.json']
const PROJECT_DEPLOY_CONFIG = '.stratawp-deploy.json'
const SECRET_KEYS = ['password', 'passphrase'] as const
const SYNC_CONFIG = '.stratawp-sync.json'
/** Where .stratawp-sync.json keeps secrets: [section, key] inside each environment. */
const SYNC_SECRET_KEYS = [
  ['database', 'password'],
  ['ssh', 'passphrase'],
] as const

function isLiteralSecret(value: unknown): boolean {
  return typeof value === 'string' && value !== '' && !/^\$\{[^}]+\}$/.test(value)
}

function readJson(file: string): { value?: unknown; error?: string } {
  try {
    return { value: JSON.parse(readFileSync(file, 'utf-8')) }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

function result(id: string, title: string, status: DoctorStatus, message: string): DoctorResult {
  return { id, title, status, message }
}

function themeEngines(themeDir: string): { node: string; pnpm: string; source: string } {
  const file = join(themeDir, 'package.json')
  if (existsSync(file)) {
    const { value } = readJson(file)
    const engines = (value as { engines?: Record<string, unknown> } | undefined)?.engines
    if (engines && typeof engines === 'object') {
      return {
        node: typeof engines.node === 'string' ? engines.node : DEFAULT_ENGINES.node,
        pnpm: typeof engines.pnpm === 'string' ? engines.pnpm : DEFAULT_ENGINES.pnpm,
        source: 'package.json engines',
      }
    }
  }
  return { ...DEFAULT_ENGINES, source: 'StrataWP minimum' }
}

export async function checkNode(env: DoctorEnv): Promise<DoctorResult> {
  const { node, source } = themeEngines(env.themeDir)
  const title = 'Node.js version'
  if (!semver.validRange(node)) {
    return result('node', title, 'warn', `cannot read the range "${node}" (${source})`)
  }
  return semver.satisfies(env.nodeVersion, node)
    ? result('node', title, 'pass', `${env.nodeVersion} satisfies ${node} (${source})`)
    : result('node', title, 'fail', `${env.nodeVersion} does not satisfy ${node} (${source})`)
}

export async function checkPnpm(env: DoctorEnv): Promise<DoctorResult> {
  const { pnpm, source } = themeEngines(env.themeDir)
  const title = 'pnpm version'
  const { ok, stdout } = await env.run('pnpm', ['--version'])
  const version = stdout.trim()
  if (!ok || !semver.valid(version)) {
    return result('pnpm', title, 'fail', 'pnpm was not found on PATH')
  }
  if (!semver.validRange(pnpm)) {
    return result('pnpm', title, 'warn', `cannot read the range "${pnpm}" (${source})`)
  }
  return semver.satisfies(version, pnpm)
    ? result('pnpm', title, 'pass', `${version} satisfies ${pnpm} (${source})`)
    : result('pnpm', title, 'fail', `${version} does not satisfy ${pnpm} (${source})`)
}

/** Reads a style.css header value, the way WordPress does (first match, trimmed). */
export function readStyleHeader(css: string, name: string): string | undefined {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`^[ \\t/*#@]*${escaped}:(.*)$`, 'im'))
  const value = match?.[1].replace(/\s*(?:\*\/|\?>).*$/, '').trim()
  return value ? value : undefined
}

export async function checkStyleHeaders(env: DoctorEnv): Promise<DoctorResult> {
  const title = 'style.css headers'
  const file = join(env.themeDir, 'style.css')
  if (!existsSync(file)) {
    return result(
      'style-headers',
      title,
      'fail',
      'style.css is missing: run doctor from a theme directory'
    )
  }
  const css = readFileSync(file, 'utf-8')
  const php = readStyleHeader(css, 'Requires PHP')
  const wp = readStyleHeader(css, 'Requires at least')
  const missing = [!php && 'Requires PHP', !wp && 'Requires at least'].filter(Boolean)
  if (missing.length > 0) {
    return result('style-headers', title, 'warn', `missing ${missing.join(' and ')}`)
  }
  return result('style-headers', title, 'pass', `Requires PHP ${php}, Requires at least ${wp}`)
}

export async function checkCore(env: DoctorEnv): Promise<DoctorResult> {
  const title = 'StrataWP core'
  const coreDir = join(env.themeDir, 'vendor', 'stratawp', 'core')
  if (!existsSync(coreDir)) {
    if (!usesCore(env.themeDir)) return result('core', title, 'pass', 'not used by this theme')
    return result('core', title, 'fail', 'vendor/stratawp/core is missing')
  }
  if (!existsSync(join(coreDir, 'autoload.php'))) {
    // Composer installs of core v2.5.0 and earlier have no autoload.php. The
    // theme loads them through vendor/autoload.php, and `stratawp bundle`
    // writes the Composer-free autoloader into the production bundle.
    if (
      existsSync(join(env.themeDir, 'vendor', 'autoload.php')) &&
      existsSync(join(coreDir, 'src', 'Theme.php'))
    ) {
      return result(
        'core',
        title,
        'pass',
        'vendor/stratawp/core installed by Composer (loaded through vendor/autoload.php)'
      )
    }
    return result('core', title, 'fail', 'vendor/stratawp/core/autoload.php is missing')
  }
  return result('core', title, 'pass', 'vendor/stratawp/core/autoload.php found')
}

/**
 * `composer update stratawp/core` needs composer.lock: without one Composer refuses a
 * partial update. A fresh scaffold has no lock until `composer install` runs.
 */
export async function checkComposerLock(env: DoctorEnv): Promise<DoctorResult> {
  const title = 'Composer lock'
  const file = join(env.themeDir, 'composer.json')
  if (!existsSync(file)) return result('composer-lock', title, 'pass', 'no composer.json')
  const { value, error } = readJson(file)
  if (error)
    return result('composer-lock', title, 'fail', `composer.json is not valid JSON: ${error}`)
  if (!requiresCore(value as ComposerJson)) {
    return result('composer-lock', title, 'pass', `composer.json does not require ${CORE_PACKAGE}`)
  }
  if (!existsSync(join(env.themeDir, 'composer.lock'))) {
    return result(
      'composer-lock',
      title,
      'warn',
      `composer.lock is missing, so \`composer update ${CORE_PACKAGE}\` fails: run \`composer install\` to create it`
    )
  }
  return result('composer-lock', title, 'pass', 'composer.lock found')
}

let themeSchemaValidator: ReturnType<Ajv['compile']> | undefined

function themeSchema(): ReturnType<Ajv['compile']> {
  if (!themeSchemaValidator) {
    // schemas/ sits at the package root: one level above dist/index.js, two above src/doctor/.
    const here = dirname(fileURLToPath(import.meta.url))
    const file = ['..', '../..']
      .map((up) => join(here, up, 'schemas', 'theme.schema.json'))
      .find((candidate) => existsSync(candidate))
    if (!file) throw new Error('the bundled theme.json schema is missing from @stratawp/cli')
    const { $comment: _comment, ...schema } = JSON.parse(readFileSync(file, 'utf-8'))
    themeSchemaValidator = new Ajv({ allErrors: true, strict: false }).compile(schema)
  }
  return themeSchemaValidator
}

export async function checkThemeJson(env: DoctorEnv): Promise<DoctorResult> {
  const title = 'theme.json'
  const file = join(env.themeDir, 'theme.json')
  if (!existsSync(file)) {
    return result('theme-json', title, 'fail', 'theme.json is missing')
  }
  const { value, error } = readJson(file)
  if (error !== undefined) {
    return result('theme-json', title, 'fail', `theme.json is not valid JSON: ${error}`)
  }
  const validate = themeSchema()
  if (validate(value)) {
    return result('theme-json', title, 'pass', 'valid against the bundled theme.json schema')
  }
  const errors = validate.errors ?? []
  const shown = errors
    .slice(0, 3)
    .map((e) => `${e.instancePath || '/'} ${e.message ?? 'is invalid'}`)
    .join('; ')
  const more = errors.length > 3 ? ` (and ${errors.length - 3} more)` : ''
  return result('theme-json', title, 'fail', `schema errors: ${shown}${more}`)
}

export async function checkBuild(env: DoctorEnv): Promise<DoctorResult> {
  const title = 'Production build'
  return existsSync(join(env.themeDir, 'dist', '.vite', 'manifest.json'))
    ? result('build', title, 'pass', 'dist/.vite/manifest.json found')
    : result('build', title, 'warn', 'dist/.vite/manifest.json is missing: run pnpm build')
}

export async function checkWpCli(env: DoctorEnv): Promise<DoctorResult> {
  const title = 'WP-CLI'
  const { ok } = await env.run('wp', ['--info'])
  return ok
    ? result('wp-cli', title, 'pass', 'wp --info ran')
    : result('wp-cli', title, 'warn', 'wp was not found or failed: bake and sync need WP-CLI')
}

/** Environments whose password or passphrase is stored as text instead of a ${VAR} reference. */
export function plaintextSecrets(config: unknown): string[] {
  const environments = (config as { environments?: Record<string, unknown> } | null)?.environments
  if (!environments || typeof environments !== 'object') return []
  const found: string[] = []
  for (const [name, env] of Object.entries(environments)) {
    if (!env || typeof env !== 'object') continue
    for (const key of SECRET_KEYS) {
      if (isLiteralSecret((env as Record<string, unknown>)[key])) found.push(`${name}.${key}`)
    }
  }
  return found
}

export async function checkDeployConfig(env: DoctorEnv): Promise<DoctorResult> {
  const title = 'Deploy config'
  const files = [
    { label: PROJECT_DEPLOY_CONFIG, path: join(env.themeDir, PROJECT_DEPLOY_CONFIG) },
    {
      label: '~/' + GLOBAL_DEPLOY_CONFIG.join('/'),
      path: join(env.homeDir, ...GLOBAL_DEPLOY_CONFIG),
    },
  ].filter((f) => existsSync(f.path))
  if (files.length === 0) {
    return result(
      'deploy-config',
      title,
      'pass',
      'no deploy config (run stratawp deploy:setup to add one)'
    )
  }
  const plaintext: string[] = []
  for (const file of files) {
    const { value, error } = readJson(file.path)
    if (error !== undefined) {
      return result('deploy-config', title, 'fail', `${file.label} cannot be read: ${error}`)
    }
    plaintext.push(...plaintextSecrets(value).map((key) => `${file.label}: ${key}`))
  }
  if (plaintext.length > 0) {
    return result(
      'deploy-config',
      title,
      'warn',
      `plaintext secrets (use \${VAR} and .env): ${plaintext.join(', ')}`
    )
  }
  return result('deploy-config', title, 'pass', `${files.map((f) => f.label).join(', ')} readable`)
}

/** Environments in .stratawp-sync.json whose database password or SSH passphrase is stored as text. */
export function syncPlaintextSecrets(config: unknown): string[] {
  const environments = (config as { environments?: Record<string, unknown> } | null)?.environments
  if (!environments || typeof environments !== 'object') return []
  const found: string[] = []
  for (const [name, env] of Object.entries(environments)) {
    if (!env || typeof env !== 'object') continue
    for (const [section, key] of SYNC_SECRET_KEYS) {
      const block = (env as Record<string, unknown>)[section]
      if (
        block &&
        typeof block === 'object' &&
        isLiteralSecret((block as Record<string, unknown>)[key])
      ) {
        found.push(`${name}.${section}.${key}`)
      }
    }
  }
  return found
}

export async function checkSyncConfig(env: DoctorEnv): Promise<DoctorResult> {
  const title = 'Sync config'
  const file = join(env.themeDir, SYNC_CONFIG)
  if (!existsSync(file)) return result('sync-config', title, 'pass', `no ${SYNC_CONFIG}`)
  const { value, error } = readJson(file)
  if (error !== undefined) {
    return result('sync-config', title, 'fail', `${SYNC_CONFIG} cannot be read: ${error}`)
  }
  const plaintext = syncPlaintextSecrets(value)
  if (plaintext.length > 0) {
    return result(
      'sync-config',
      title,
      'warn',
      `plaintext secrets (use \${VAR} and .env): ${plaintext.join(', ')}`
    )
  }
  return result('sync-config', title, 'pass', `${SYNC_CONFIG} readable`)
}

export async function checkDeployConfigMode(env: DoctorEnv): Promise<DoctorResult> {
  const title = 'Deploy config permissions'
  const label = '~/' + GLOBAL_DEPLOY_CONFIG.join('/')
  const file = join(env.homeDir, ...GLOBAL_DEPLOY_CONFIG)
  if (!existsSync(file)) {
    return result('deploy-config-mode', title, 'pass', `${label} does not exist`)
  }
  if (env.platform === 'win32') {
    return result('deploy-config-mode', title, 'pass', 'file modes are not checked on Windows')
  }
  const mode = statSync(file).mode & 0o777
  const octal = mode.toString(8).padStart(3, '0')
  return mode === 0o600
    ? result('deploy-config-mode', title, 'pass', `${label} is 600`)
    : result(
        'deploy-config-mode',
        title,
        'warn',
        `${label} is ${octal}, expected 600: chmod 600 ${label}`
      )
}

export const CHECKS = [
  checkNode,
  checkPnpm,
  checkStyleHeaders,
  checkCore,
  checkComposerLock,
  checkThemeJson,
  checkBuild,
  checkWpCli,
  checkDeployConfig,
  checkDeployConfigMode,
  checkSyncConfig,
]

export async function runDoctor(env: DoctorEnv): Promise<DoctorResult[]> {
  const results: DoctorResult[] = []
  for (const check of CHECKS) results.push(await check(env))
  return results
}
