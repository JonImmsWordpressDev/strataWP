// packages/sync/src/database/connection.ts
import { readFileSync } from 'node:fs'
import * as os from 'node:os'
import type { DatabaseConfig } from '../types.js'

/**
 * The TLS options mysql2 gets for a config: undefined (plaintext) when `ssl` is
 * unset or false. `ca` is PEM text or a path to a PEM file, and certificates
 * are verified unless `rejectUnauthorized` is false.
 */
export function tlsOptions(
  ssl: DatabaseConfig['ssl'],
  readFile: (file: string) => string = (file) => readFileSync(file, 'utf8')
): { ca?: string; rejectUnauthorized: boolean } | undefined {
  if (!ssl) return undefined
  const options: { ca?: string; rejectUnauthorized: boolean } = {
    rejectUnauthorized: ssl.rejectUnauthorized !== false,
  }
  if (ssl.ca) options.ca = loadCa(ssl.ca, readFile)
  return options
}

function loadCa(ca: string, readFile: (file: string) => string): string {
  if (ca.includes('-----BEGIN')) return ca
  try {
    return readFile(ca.replace(/^~(?=$|\/)/, os.homedir()))
  } catch (error) {
    throw new Error(
      `Could not read the database CA certificate ${ca}: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/** mysql2 connection options for a config, without per-use settings. */
export function connectionOptions(config: DatabaseConfig) {
  const ssl = tlsOptions(config.ssl)
  return {
    host: config.host,
    port: config.port || 3306,
    user: config.user,
    password: config.password,
    database: config.database,
    ...(config.socketPath ? { socketPath: config.socketPath } : {}),
    ...(ssl ? { ssl } : {}),
  }
}
