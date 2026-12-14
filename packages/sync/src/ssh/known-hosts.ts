// packages/sync/src/ssh/known-hosts.ts
/**
 * SSH host key verification against an OpenSSH known_hosts file.
 *
 * ssh2 (under node-ssh and ssh2-sftp-client) accepts any host key unless it is
 * given a hostVerifier, which leaves deploys and database pulls open to a
 * man-in-the-middle. This checks the server's key the way OpenSSH does with
 * StrictHostKeyChecking=yes, or accept-new when asked:
 *
 * - plain, comma-separated, wildcard (* ?), negated (!) and hashed (|1|) host patterns;
 * - [host]:port entries for non-standard ports;
 * - @revoked keys are always refused; @cert-authority lines are ignored.
 *
 * Unknown hosts are refused unless hostKeyChecking is 'accept-new', which records
 * the key on first contact. A host whose recorded key differs is always refused.
 */

import { createHash, createHmac } from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

/** 'yes' refuses unknown hosts. 'accept-new' records them on first contact. */
export type HostKeyChecking = 'yes' | 'accept-new'

export interface HostKeyOptions {
  host: string
  port?: number
  /** Defaults to ~/.ssh/known_hosts */
  knownHostsPath?: string
  /** Defaults to 'yes' */
  hostKeyChecking?: HostKeyChecking
}

export type HostKeyFailure = 'unknown' | 'changed' | 'revoked'

export class HostKeyError extends Error {
  constructor(
    message: string,
    readonly reason: HostKeyFailure,
    readonly host: string,
    readonly port: number,
    readonly keyType: string,
    readonly fingerprint: string,
    readonly knownHostsPath: string,
    /** The key the server offered, in SSH wire format, for trustHostKey() after the user confirms it. */
    readonly key: Buffer
  ) {
    super(message)
    this.name = 'HostKeyError'
  }
}

interface KnownHostEntry {
  marker?: string
  hosts: string
  keyType: string
  key: string
}

export function defaultKnownHostsPath(): string {
  return path.join(os.homedir(), '.ssh', 'known_hosts')
}

/** The name OpenSSH records a host under: `host`, or `[host]:port` off port 22. */
export function knownHostsName(host: string, port = 22): string {
  return port === 22 ? host : `[${host}]:${port}`
}

/** SHA256 fingerprint in the format `ssh-keygen -l` and OpenSSH prompts print. */
export function fingerprintSha256(key: Buffer): string {
  return 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '')
}

/** The algorithm name at the start of an SSH wire-format public key, e.g. ssh-ed25519. */
function keyTypeOf(key: Buffer): string {
  if (key.length < 4) return 'unknown'
  const length = key.readUInt32BE(0)
  if (length === 0 || length > key.length - 4) return 'unknown'
  return key.subarray(4, 4 + length).toString('ascii')
}

function parseKnownHosts(text: string): KnownHostEntry[] {
  const entries: KnownHostEntry[] = []
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const fields = line.split(/\s+/)
    const marker = fields[0].startsWith('@') ? fields.shift() : undefined
    if (fields.length < 3) continue
    entries.push({ marker, hosts: fields[0], keyType: fields[1], key: fields[2] })
  }
  return entries
}

function globMatches(pattern: string, name: string): boolean {
  const source = pattern
    .split('')
    .map((char) => {
      if (char === '*') return '.*'
      if (char === '?') return '.'
      return char.replace(/[.+^${}()|[\]\\]/g, '\\$&')
    })
    .join('')
  return new RegExp(`^${source}$`, 'i').test(name)
}

function hostsFieldMatches(hosts: string, name: string): boolean {
  if (hosts.startsWith('|1|')) {
    const [, , salt, hash] = hosts.split('|')
    if (!salt || !hash) return false
    const digest = createHmac('sha1', Buffer.from(salt, 'base64')).update(name).digest('base64')
    return digest === hash
  }

  let matched = false
  for (const pattern of hosts.split(',')) {
    const negated = pattern.startsWith('!')
    if (globMatches(negated ? pattern.slice(1) : pattern, name)) {
      if (negated) return false
      matched = true
    }
  }
  return matched
}

function readKnownHosts(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw error
  }
}

/** Append a host key to known_hosts, creating ~/.ssh (0700) and the file (0600) if needed. */
export function trustHostKey(key: Buffer, options: HostKeyOptions): void {
  const file = options.knownHostsPath ?? defaultKnownHostsPath()
  const existing = readKnownHosts(file)
  const separator = existing && !existing.endsWith('\n') ? '\n' : ''
  const entry = `${knownHostsName(options.host, options.port ?? 22)} ${keyTypeOf(key)} ${key.toString('base64')}\n`

  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  fs.appendFileSync(file, separator + entry, { mode: 0o600 })
}

/**
 * Check a server's host key against known_hosts. Returns when the key is
 * trusted (or newly recorded under accept-new); throws HostKeyError otherwise.
 */
export function verifyHostKey(key: Buffer, options: HostKeyOptions): void {
  const file = options.knownHostsPath ?? defaultKnownHostsPath()
  const port = options.port ?? 22
  const name = knownHostsName(options.host, port)
  const keyType = keyTypeOf(key)
  const encoded = key.toString('base64')
  const fingerprint = fingerprintSha256(key)
  const fail = (reason: HostKeyFailure, message: string) =>
    new HostKeyError(message, reason, options.host, port, keyType, fingerprint, file, key)

  const entries = parseKnownHosts(readKnownHosts(file))

  if (
    entries.some(
      (e) => e.marker === '@revoked' && e.key === encoded && hostsFieldMatches(e.hosts, name)
    )
  ) {
    throw fail(
      'revoked',
      `The ${keyType} host key ${fingerprint} for ${name} is marked @revoked in ${file}. Refusing to connect.`
    )
  }

  const recorded = entries.filter((e) => !e.marker && hostsFieldMatches(e.hosts, name))
  if (recorded.some((e) => e.key === encoded)) return

  if (recorded.length > 0) {
    throw fail(
      'changed',
      [
        `Host key for ${name} does not match ${file}.`,
        `The server offered a ${keyType} key with fingerprint ${fingerprint}.`,
        'Someone may be intercepting the connection, or the server was rebuilt or moved.',
        'Confirm the new fingerprint with your host before trusting it, then remove the old entry with:',
        `  ssh-keygen -R "${name}" -f "${file}"`,
      ].join('\n')
    )
  }

  if (options.hostKeyChecking === 'accept-new') {
    trustHostKey(key, options)
    return
  }

  throw fail(
    'unknown',
    [
      `Host key for ${name} is not in ${file}.`,
      `The server offered a ${keyType} key with fingerprint ${fingerprint}.`,
      'Confirm that fingerprint with your host, then trust it with:',
      `  ssh-keyscan -p ${port} ${options.host} >> "${file}"`,
      `or connect once with: ssh -p ${port} ${options.host}`,
      'To record new hosts automatically on first connect, set "hostKeyChecking": "accept-new" for this environment.',
    ].join('\n')
  )
}

/**
 * A synchronous ssh2 hostVerifier. ssh2 only reports "Host denied" when it
 * returns false, so takeError() gives back the HostKeyError with the reason
 * and fingerprint for the caller to throw instead.
 */
export function createHostVerifier(options: HostKeyOptions): {
  hostVerifier: (key: Buffer) => boolean
  takeError: () => HostKeyError | undefined
} {
  let failure: HostKeyError | undefined
  return {
    hostVerifier: (key: Buffer) => {
      try {
        verifyHostKey(key, options)
        failure = undefined
        return true
      } catch (error) {
        if (error instanceof HostKeyError) {
          failure = error
          return false
        }
        throw error
      }
    },
    takeError: () => failure,
  }
}
