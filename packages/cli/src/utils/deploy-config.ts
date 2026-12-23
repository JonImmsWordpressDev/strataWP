/**
 * Configuration Management for Deployment
 */

import fs from 'fs-extra'
import path from 'path'
import os from 'os'
import { config as loadEnv } from 'dotenv'
import type { HostKeyChecking } from '@stratawp/sync'

export interface DatabaseConfig {
  enabled: boolean
  localUrl: string
  remoteUrl: string
  tables?: string[]
  skipColumns?: string[]
}

export interface PostDeployConfig {
  clearCache?: boolean
  resetOpcache?: boolean
  wpCliCommands?: string[]
  wpRootPath?: string
}

export interface BackupConfig {
  enabled?: boolean
  keepLast?: number
}

export interface RsyncConfig {
  enabled: boolean
  excludeFrom?: string
  /** @deprecated Ignored: rsync's --delete did nothing with --files-from. Use `deleteRemoved`. */
  deleteOrphaned?: boolean
}

export interface EnvironmentConfig {
  type: 'ftp' | 'sftp' | 'ssh' | 'git' | 'local'
  host: string
  port: number
  username: string
  password?: string
  privateKey?: string
  passphrase?: string
  remotePath: string
  remoteName?: string // For git deployments
  branch?: string // For git deployments
  provider?: string // For managed hosting (wpengine, flywheel, etc.)
  secure?: boolean // For FTP: FTPS (TLS) unless explicitly false; implicit TLS on port 990
  buildBefore: boolean
  commitBuiltAssets?: boolean // For git deployments
  database?: DatabaseConfig
  postDeploy?: PostDeployConfig
  backup?: BackupConfig
  backupPath?: string // Remote directory for deploy backups; SSH defaults to ~/.stratawp-backups/<slug>
  rsync?: RsyncConfig
  /**
   * Delete files from the server that were removed locally since the last
   * successful deploy. `deploy:setup` sets it to true; a config without it keeps false.
   */
  deleteRemoved?: boolean
  localWpCli?: string
  wpCli?: string // For local environments: WP-CLI command line, split on whitespace
  wpPath?: string // Passed to WP-CLI as --path=
  knownHostsPath?: string // SSH/SFTP: defaults to ~/.ssh/known_hosts
  hostKeyChecking?: HostKeyChecking // SSH/SFTP: 'yes' (default) refuses unknown hosts; 'accept-new' records them on first connect
  protected?: boolean // rollback makes you type the environment name; --force cannot skip it
}

export interface DefaultsConfig {
  buildCommand: string
  deployIgnore: string[]
  deployInclude: string[]
}

/**
 * The deploy defaults `deploy:setup` writes. A project config without a
 * `defaults` block, or with only some of its keys, gets the rest from here (see
 * resolveDeployDefaults), so it never falls back to uploading every file.
 */
export const DEFAULT_DEPLOY_DEFAULTS: DefaultsConfig = {
  buildCommand: 'pnpm build',
  deployIgnore: [
    'node_modules/',
    'src/',
    '.git/',
    '.turbo/',
    '*.log',
    '.env*',
    '*.md',
    'README*',
    'tsconfig.json',
    'vite.config.ts',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    '.DS_Store',
    '.idea/',
    '.vscode/',
  ],
  deployInclude: [
    'dist/**',
    'vendor/**',
    '*.php',
    'theme.json',
    'style.css',
    'screenshot.png',
    'templates/**',
    'parts/**',
    'patterns/**',
    'inc/**',
    'assets/**',
    'styles/**',
  ],
}

/** A config's deploy defaults, with each missing key taken from DEFAULT_DEPLOY_DEFAULTS. */
export function resolveDeployDefaults(
  config: { defaults?: Partial<DefaultsConfig> } | null | undefined
): DefaultsConfig {
  const defaults = config?.defaults ?? {}
  return {
    buildCommand: defaults.buildCommand || DEFAULT_DEPLOY_DEFAULTS.buildCommand,
    deployIgnore: defaults.deployIgnore ?? DEFAULT_DEPLOY_DEFAULTS.deployIgnore,
    deployInclude: defaults.deployInclude ?? DEFAULT_DEPLOY_DEFAULTS.deployInclude,
  }
}

export interface DeploymentConfig {
  version: string
  environments: Record<string, EnvironmentConfig>
  defaults: DefaultsConfig
}

/**
 * Whether `dir` is a WordPress theme folder: it has a `style.css` whose header
 * names the theme (`Theme Name:`).
 */
export async function isThemeDirectory(dir: string): Promise<boolean> {
  const stylePath = path.join(dir, 'style.css')
  if (!(await fs.pathExists(stylePath))) return false
  // WordPress reads the header from the first 8 KiB of the file.
  const head = (await fs.readFile(stylePath, 'utf-8')).slice(0, 8192)
  return /^[ \t/*#@]*Theme Name:[ \t]*\S/im.test(head)
}

/**
 * The name of the `.env` variable `deploy:setup` points a secret at, for
 * example `STRATAWP_DEPLOY_PRODUCTION_PASSWORD`. Characters a shell variable
 * cannot hold become `_`.
 */
export function deploySecretVar(environment: string, secret: 'PASSWORD' | 'PASSPHRASE'): string {
  const name = environment
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return `STRATAWP_DEPLOY_${name || 'ENV'}_${secret}`
}

/**
 * Why a theme folder without its own `.stratawp-deploy.json` must not use `environment` from the
 * global config: the environment's `remotePath` does not end in this theme's folder name, so it
 * is probably another theme's remote. Null when the last segment of `remotePath` is the folder
 * name. Commands that change a site refuse on a refusal unless `--use-global-config` is passed.
 */
export function globalFallbackRefusal(
  environment: string,
  envConfig: { remotePath?: string },
  themeDir: string,
  globalConfigPath: string
): string | null {
  const folder = path.basename(path.resolve(themeDir))
  const remote = (envConfig.remotePath ?? '').replace(/\\/g, '/').replace(/\/+$/, '')
  if (remote && path.posix.basename(remote) === folder) return null
  return (
    `"${environment}" comes from the global deploy config (${globalConfigPath}) because this theme has no .stratawp-deploy.json.\n` +
    `  Its remotePath (${remote || 'not set'}) does not end in this theme's folder name (${folder}), so it may be another theme's remote.\n` +
    '  Run stratawp deploy:setup in this folder to create a project config, or pass --use-global-config to use it anyway.'
  )
}

/** Where `deploy:setup` saves: the theme's own file, or the shared global one. */
export interface SetupTarget {
  scope: 'project' | 'global'
  path: string
}

/**
 * The `${VAR}` references in an environment that are still references after
 * load(): the variable is missing (or empty) in both the environment and `.env`.
 * Without this check the reference itself is sent, as the password for example.
 */
export function unresolvedEnvReferences(envConfig: EnvironmentConfig): string[] {
  const values = [
    envConfig.host,
    envConfig.username,
    envConfig.password,
    envConfig.privateKey,
    envConfig.passphrase,
    envConfig.remotePath,
    envConfig.database?.localUrl,
    envConfig.database?.remoteUrl,
  ]
  const names = values
    .filter((value): value is string => typeof value === 'string' && value.startsWith('${'))
    .map((value) => (value.endsWith('}') ? value.slice(2, -1) : value))
  return [...new Set(names)]
}

/** The refusal for an environment with unresolved `${VAR}` references, or null when there are none. */
export function unresolvedEnvRefusal(
  environment: string,
  envConfig: EnvironmentConfig
): string | null {
  const names = unresolvedEnvReferences(envConfig)
  if (names.length === 0) return null
  const list = names.map((name) => '${' + name + '}').join(', ')
  return (
    `Environment "${environment}" references ${names.length === 1 ? 'a variable that is' : 'variables that are'} ` +
    `not set: ${list}. Set ${names.length === 1 ? 'it' : 'them'} in the environment or in .env, then run again.`
  )
}

export class DeployConfigManager {
  private configPath: string
  private projectConfigPath: string
  private envPath: string

  private loadDotEnv: boolean

  private cwd: string

  constructor(cwd: string = process.cwd(), options: { loadDotEnv?: boolean } = {}) {
    this.cwd = cwd
    this.loadDotEnv = options.loadDotEnv ?? true
    const homeDir = os.homedir()
    this.configPath = path.join(homeDir, '.stratawp', 'deploy-config.json')
    this.projectConfigPath = path.join(cwd, '.stratawp-deploy.json')
    this.envPath = path.join(cwd, '.env')
  }

  /**
   * Load configuration from file or environment
   */
  async load(): Promise<DeploymentConfig | null> {
    // First, try loading from .env file
    if (this.loadDotEnv) loadEnv({ path: this.envPath })

    // Try loading from project-specific config first
    if (await fs.pathExists(this.projectConfigPath)) {
      const config = await fs.readJSON(this.projectConfigPath)
      return this.resolveEnvVariables(config)
    }

    // Fallback to global config file
    if (await fs.pathExists(this.configPath)) {
      const config = await fs.readJSON(this.configPath)
      return this.resolveEnvVariables(config)
    }

    return null
  }

  /**
   * Load a specific environment configuration
   */
  async loadEnvironment(environment: string): Promise<EnvironmentConfig | null> {
    const config = await this.load()
    if (!config || !config.environments[environment]) {
      return null
    }

    return config.environments[environment]
  }

  /**
   * The refusal for using `environment` from the global config in this folder (see
   * globalFallbackRefusal), or null when the project file is read or the remote matches.
   */
  async globalFallbackRefusal(
    environment: string,
    envConfig: { remotePath?: string }
  ): Promise<string | null> {
    if (await fs.pathExists(this.projectConfigPath)) return null
    return globalFallbackRefusal(environment, envConfig, this.cwd, this.configPath)
  }

  /**
   * List all configured environments
   */
  async listEnvironments(): Promise<string[]> {
    const config = await this.load()
    if (!config) {
      return []
    }

    return Object.keys(config.environments)
  }

  /**
   * Save configuration to file.
   *
   * Pass the raw configuration, as read from disk with its ${VAR} references
   * intact — never the result of load(), which has secrets resolved from .env.
   * The file is written readable by its owner only, because it may hold
   * credentials the user chose to store in plain text.
   */
  async save(config: DeploymentConfig, useProjectConfig = false): Promise<void> {
    const targetPath = useProjectConfig ? this.projectConfigPath : this.configPath
    await this.writeConfigFile(targetPath, config)
  }

  /**
   * Add or update an environment configuration
   */
  async saveEnvironment(
    environment: string,
    envConfig: EnvironmentConfig,
    useProjectConfig = false
  ): Promise<void> {
    // Read the target file unresolved: load() would merge in the other file's
    // environments and replace ${VAR} references with the secrets themselves.
    const targetPath = useProjectConfig ? this.projectConfigPath : this.configPath
    const config = (await this.readRawConfig(targetPath)) ?? {
      version: '1.0',
      environments: {},
      defaults: this.getDefaultConfig(),
    }

    config.environments[environment] = envConfig
    await this.writeConfigFile(targetPath, config)
  }

  /**
   * Where `deploy:setup` saves. In a theme folder that is the theme's own
   * `.stratawp-deploy.json`, so one theme never sees another's environments;
   * anywhere else it is the global `~/.stratawp/deploy-config.json`, as before.
   * Reading still falls back to the global file while a theme has no project file.
   */
  async setupTarget(): Promise<SetupTarget> {
    return (await isThemeDirectory(this.cwd))
      ? { scope: 'project', path: this.projectConfigPath }
      : { scope: 'global', path: this.configPath }
  }

  /** The file load() reads: the project file, else the global one, else null. */
  async activeConfigPath(): Promise<string | null> {
    if (await fs.pathExists(this.projectConfigPath)) return this.projectConfigPath
    if (await fs.pathExists(this.configPath)) return this.configPath
    return null
  }

  /** Environment names in one file (project or global), without merging or resolving anything. */
  async environmentNames(useProjectConfig: boolean): Promise<string[]> {
    const config = await this.readRawConfig(
      useProjectConfig ? this.projectConfigPath : this.configPath
    )
    return config ? Object.keys(config.environments) : []
  }

  /**
   * Start the project file from the global one: its `defaults` and the named
   * environments, exactly as stored (`${VAR}` references stay references). Does
   * nothing when the project file already exists.
   */
  async seedProjectFromGlobal(environments: string[]): Promise<void> {
    if (await fs.pathExists(this.projectConfigPath)) return
    const global = await this.readRawConfig(this.configPath)
    if (!global) return
    const picked = Object.fromEntries(
      Object.entries(global.environments).filter(([name]) => environments.includes(name))
    )
    await this.writeConfigFile(this.projectConfigPath, {
      version: global.version ?? '1.0',
      environments: picked,
      defaults: global.defaults ?? this.getDefaultConfig(),
    })
  }

  /**
   * Delete an environment configuration from the file that holds it
   */
  async deleteEnvironment(environment: string): Promise<void> {
    // Same lookup order as load(): the project file wins over the global one.
    for (const configPath of [this.projectConfigPath, this.configPath]) {
      const config = await this.readRawConfig(configPath)
      if (config && environment in config.environments) {
        delete config.environments[environment]
        await this.writeConfigFile(configPath, config)
        return
      }
    }
  }

  /**
   * Read a config file exactly as stored, with ${VAR} references unresolved
   */
  private async readRawConfig(configPath: string): Promise<DeploymentConfig | null> {
    if (!(await fs.pathExists(configPath))) {
      return null
    }
    const config = (await fs.readJSON(configPath)) as DeploymentConfig
    config.environments ??= {}
    return config
  }

  /**
   * Write a config file with owner-only permissions (0600)
   */
  private async writeConfigFile(configPath: string, config: DeploymentConfig): Promise<void> {
    await fs.ensureDir(path.dirname(configPath))
    await fs.writeJSON(configPath, config, { spaces: 2, mode: 0o600 })
    // writeFile's mode only applies when it creates the file; tighten existing ones too.
    await fs.chmod(configPath, 0o600)
  }

  /**
   * Check if configuration exists
   */
  async exists(): Promise<boolean> {
    return (await fs.pathExists(this.configPath)) || (await fs.pathExists(this.projectConfigPath))
  }

  /**
   * Check if a specific environment exists
   */
  async environmentExists(environment: string): Promise<boolean> {
    const config = await this.load()
    return config !== null && environment in config.environments
  }

  /**
   * Delete all deployment configuration
   */
  async delete(): Promise<void> {
    if (await fs.pathExists(this.configPath)) {
      await fs.remove(this.configPath)
    }
    if (await fs.pathExists(this.projectConfigPath)) {
      await fs.remove(this.projectConfigPath)
    }
  }

  /**
   * Get configuration file path
   */
  getConfigPath(): string {
    return this.configPath
  }

  /**
   * Get project-specific configuration file path
   */
  getProjectConfigPath(): string {
    return this.projectConfigPath
  }

  /**
   * Create a .env.example file with deployment configuration template
   */
  async createEnvExample(): Promise<void> {
    const examplePath = path.join(process.cwd(), '.env.example')
    const content = `# StrataWP Deployment Configuration

# FTP/SFTP Credentials
STRATAWP_DEPLOY_PRODUCTION_HOST=ftp.example.com
STRATAWP_DEPLOY_PRODUCTION_PORT=21
STRATAWP_DEPLOY_PRODUCTION_USERNAME=username
STRATAWP_DEPLOY_PRODUCTION_PASSWORD=secure_password
STRATAWP_DEPLOY_PRODUCTION_PATH=/public_html/wp-content/themes/my-theme

# SSH Configuration (for VPS deployment)
STRATAWP_DEPLOY_STAGING_HOST=staging.example.com
STRATAWP_DEPLOY_STAGING_PORT=22
STRATAWP_DEPLOY_STAGING_USERNAME=deploy-user
STRATAWP_DEPLOY_STAGING_KEY_PATH=~/.ssh/id_rsa
STRATAWP_DEPLOY_STAGING_PATH=/var/www/html/wp-content/themes/my-theme

# Database URLs for search-replace
STRATAWP_DEPLOY_LOCAL_URL=http://localhost:8888/my-site
STRATAWP_DEPLOY_PRODUCTION_URL=https://example.com
STRATAWP_DEPLOY_STAGING_URL=https://staging.example.com
`

    // Check if file exists, if so, append
    if (await fs.pathExists(examplePath)) {
      const existing = await fs.readFile(examplePath, 'utf-8')
      if (!existing.includes('STRATAWP_DEPLOY')) {
        await fs.appendFile(examplePath, '\n' + content)
      }
    } else {
      await fs.writeFile(examplePath, content)
    }
  }

  /**
   * Get default configuration
   */
  private getDefaultConfig(): DefaultsConfig {
    return { ...DEFAULT_DEPLOY_DEFAULTS }
  }

  /**
   * Resolve environment variables in configuration
   * Supports ${VAR_NAME} syntax
   */
  private resolveEnvVariables(config: DeploymentConfig): DeploymentConfig {
    const resolved = JSON.parse(JSON.stringify(config)) // Deep clone

    for (const [_envName, envConfig] of Object.entries(resolved.environments) as [
      string,
      EnvironmentConfig,
    ][]) {
      // Resolve host
      if (envConfig.host && envConfig.host.startsWith('${')) {
        const varName = envConfig.host.slice(2, -1)
        envConfig.host = process.env[varName] || envConfig.host
      }

      // Resolve username
      if (envConfig.username && envConfig.username.startsWith('${')) {
        const varName = envConfig.username.slice(2, -1)
        envConfig.username = process.env[varName] || envConfig.username
      }

      // Resolve password
      if (envConfig.password && envConfig.password.startsWith('${')) {
        const varName = envConfig.password.slice(2, -1)
        envConfig.password = process.env[varName] || envConfig.password
      }

      // Resolve privateKey
      if (envConfig.privateKey && envConfig.privateKey.startsWith('${')) {
        const varName = envConfig.privateKey.slice(2, -1)
        envConfig.privateKey = process.env[varName] || envConfig.privateKey
      }

      // Resolve passphrase
      if (envConfig.passphrase && envConfig.passphrase.startsWith('${')) {
        const varName = envConfig.passphrase.slice(2, -1)
        envConfig.passphrase = process.env[varName] || envConfig.passphrase
      }

      // Resolve remotePath
      if (envConfig.remotePath && envConfig.remotePath.startsWith('${')) {
        const varName = envConfig.remotePath.slice(2, -1)
        envConfig.remotePath = process.env[varName] || envConfig.remotePath
      }

      // Resolve database URLs
      if (envConfig.database) {
        if (envConfig.database.localUrl && envConfig.database.localUrl.startsWith('${')) {
          const varName = envConfig.database.localUrl.slice(2, -1)
          envConfig.database.localUrl = process.env[varName] || envConfig.database.localUrl
        }

        if (envConfig.database.remoteUrl && envConfig.database.remoteUrl.startsWith('${')) {
          const varName = envConfig.database.remoteUrl.slice(2, -1)
          envConfig.database.remoteUrl = process.env[varName] || envConfig.database.remoteUrl
        }
      }
    }

    return resolved
  }
}
