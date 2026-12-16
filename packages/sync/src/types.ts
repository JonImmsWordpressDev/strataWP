// Core types for @stratawp/sync

export interface DatabaseTlsOptions {
  /** CA certificate: PEM text, or a path to a PEM file */
  ca?: string
  /** Verify the server certificate (default true) */
  rejectUnauthorized?: boolean
}

export interface DatabaseConfig {
  host: string
  port?: number
  user: string
  password: string
  database: string
  /** Connect through this Unix socket instead of host and port */
  socketPath?: string
  /** TLS for the connection. Unset or false connects in plaintext. */
  ssl?: false | DatabaseTlsOptions
}

export interface SSHConfig {
  host: string
  port?: number
  username: string
  privateKey?: string
  password?: string
  passphrase?: string // Passphrase for encrypted private keys
  knownHostsPath?: string // Defaults to ~/.ssh/known_hosts
  hostKeyChecking?: 'yes' | 'accept-new' // Defaults to 'yes': unknown hosts are refused
}

export interface EnvironmentConfig {
  name: string
  url: string
  ssh?: SSHConfig
  database: DatabaseConfig
  paths: {
    wordpress: string
    uploads: string
    theme?: string
  }
}

export interface SyncConfig {
  environments: Record<string, EnvironmentConfig>
  cloud?: CloudStorageConfig
}

export interface CloudStorageConfig {
  provider: 's3' | 'r2' | 'spaces'
  bucket: string
  region?: string
  accessKey: string
  secretKey: string
  endpoint?: string // For R2/Spaces
}

export interface SnapshotManifest {
  id: string
  environment: string
  createdAt: string
  gitRef?: string
  gitBranch?: string
  themeVersion?: string
  wordpressVersion?: string
  phpVersion?: string
  files: {
    count: number
    sizeBytes: number
    hash: string
  }
  database: {
    tables: number
    sizeBytes: number
    hash: string
  }
  status: 'current' | 'stable' | 'archived'
  previousSnapshot?: string
}

export interface DiffResult {
  files: {
    added: string[]
    modified: string[]
    deleted: string[]
  }
  database: {
    tablesChanged: string[]
    rowsAdded: number
    rowsModified: number
    rowsDeleted: number
  }
}

export interface UrlReplacement {
  from: string
  to: string
}

export interface DumpOptions {
  tables?: string[]
  excludeTables?: string[]
  noData?: boolean
  compress?: boolean
}

export interface RestoreOptions {
  tables?: string[]
  urlReplacements?: UrlReplacement[]
  dryRun?: boolean
  /**
   * Load every table into a staging copy, then swap them all in with one
   * RENAME TABLE. If anything fails before the swap, the staging copies are
   * dropped and the live tables are untouched. Only accepts the statements a
   * table dump contains (DROP/CREATE/ALTER TABLE, INSERT, SET, LOCK/UNLOCK).
   */
  atomic?: boolean
}

export interface RestoreResult {
  /** Statements executed */
  statements: number
  /**
   * Atomic restore only: retired copies of the old tables that could not be
   * dropped after a successful swap. The restore itself succeeded.
   */
  leftoverTables: string[]
}

export interface SyncResult {
  success: boolean
  message: string
  details?: {
    filesTransferred?: number
    bytesTransferred?: number
    duration?: number
    errors?: string[]
  }
}
