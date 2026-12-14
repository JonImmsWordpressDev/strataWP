import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash, createHmac, generateKeyPairSync, randomBytes } from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {
  HostKeyError,
  createHostVerifier,
  fingerprintSha256,
  trustHostKey,
  verifyHostKey,
} from '../known-hosts.js'

/** An ed25519 public key in SSH wire format, as ssh2 hands it to hostVerifier. */
function sshKey(): Buffer {
  const der = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' })
  const raw = der.subarray(der.length - 32)
  const type = Buffer.from('ssh-ed25519')
  const field = (b: Buffer) => Buffer.concat([Buffer.from([0, 0, 0, b.length]), b])
  return Buffer.concat([field(type), field(raw)])
}

const line = (hosts: string, key: Buffer) => `${hosts} ssh-ed25519 ${key.toString('base64')}`

function hashed(host: string): string {
  const salt = randomBytes(20)
  const hash = createHmac('sha1', salt).update(host).digest('base64')
  return `|1|${salt.toString('base64')}|${hash}`
}

describe('known_hosts verification', () => {
  let dir: string
  let knownHostsPath: string
  let key: Buffer

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-known-hosts-'))
    knownHostsPath = path.join(dir, 'known_hosts')
    key = sshKey()
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  const write = (...lines: string[]) => fs.writeFileSync(knownHostsPath, lines.join('\n') + '\n')
  const verify = (opts: Partial<Parameters<typeof verifyHostKey>[1]> = {}) =>
    verifyHostKey(key, { host: 'example.com', knownHostsPath, ...opts })

  it('accepts a key listed for the host', () => {
    write('# comment', '', line('other.com', sshKey()), line('example.com,1.2.3.4', key))
    expect(() => verify()).not.toThrow()
  })

  it('matches non-standard ports only through [host]:port entries', () => {
    write(line('example.com', key))
    expect(() => verify({ port: 2222 })).toThrow(HostKeyError)

    write(line('[example.com]:2222', key))
    expect(() => verify({ port: 2222 })).not.toThrow()
  })

  it('matches hashed host entries', () => {
    write(line(hashed('example.com'), key), line(hashed('[example.com]:2222'), key))
    expect(() => verify()).not.toThrow()
    expect(() => verify({ port: 2222 })).not.toThrow()
    expect(() => verify({ host: 'other.com' })).toThrow(HostKeyError)
  })

  it('supports wildcard and negated patterns', () => {
    write(line('*.example.com,!bad.example.com', key))
    expect(() => verify({ host: 'www.example.com' })).not.toThrow()
    expect(() => verify({ host: 'bad.example.com' })).toThrow(HostKeyError)
  })

  it('refuses an unknown host by default and leaves known_hosts alone', () => {
    write(line('other.com', sshKey()))
    const before = fs.readFileSync(knownHostsPath, 'utf8')

    let error: unknown
    try {
      verify()
    } catch (e) {
      error = e
    }

    expect(error).toBeInstanceOf(HostKeyError)
    const hostKeyError = error as HostKeyError
    expect(hostKeyError.reason).toBe('unknown')
    expect(hostKeyError.fingerprint).toBe(fingerprintSha256(key))
    expect(hostKeyError.message).toContain(fingerprintSha256(key))
    expect(hostKeyError.message).toContain('ssh-keyscan')
    expect(fs.readFileSync(knownHostsPath, 'utf8')).toBe(before)
  })

  it('refuses an unknown host when known_hosts does not exist', () => {
    expect(() => verify()).toThrow(/not in/)
    expect(fs.existsSync(knownHostsPath)).toBe(false)
  })

  it('records a new host with accept-new, then trusts it', () => {
    const nested = path.join(dir, 'ssh', 'known_hosts')
    expect(() =>
      verifyHostKey(key, {
        host: 'example.com',
        port: 2222,
        knownHostsPath: nested,
        hostKeyChecking: 'accept-new',
      })
    ).not.toThrow()

    expect(fs.readFileSync(nested, 'utf8')).toBe(`${line('[example.com]:2222', key)}\n`)
    if (process.platform !== 'win32') {
      expect(fs.statSync(nested).mode & 0o777).toBe(0o600)
    }
    expect(() =>
      verifyHostKey(key, { host: 'example.com', port: 2222, knownHostsPath: nested })
    ).not.toThrow()
  })

  it('refuses a changed key, even with accept-new', () => {
    write(line('example.com', sshKey()))
    const before = fs.readFileSync(knownHostsPath, 'utf8')

    expect(() => verify({ hostKeyChecking: 'accept-new' })).toThrow(
      expect.objectContaining({ reason: 'changed' })
    )
    expect(fs.readFileSync(knownHostsPath, 'utf8')).toBe(before)
  })

  it('refuses a revoked key even when it is also listed as trusted', () => {
    write(line('example.com', key), `@revoked * ssh-ed25519 ${key.toString('base64')}`)
    expect(() => verify()).toThrow(expect.objectContaining({ reason: 'revoked' }))
  })

  it('ignores @cert-authority lines when matching plain keys', () => {
    write(`@cert-authority example.com ssh-ed25519 ${key.toString('base64')}`)
    expect(() => verify()).toThrow(expect.objectContaining({ reason: 'unknown' }))
  })

  it('appends a trusted key on its own line, even when the file lacks a final newline', () => {
    fs.writeFileSync(knownHostsPath, line('other.com', sshKey()))
    trustHostKey(key, { host: 'example.com', knownHostsPath })

    const lines = fs.readFileSync(knownHostsPath, 'utf8').trimEnd().split('\n')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toBe(line('example.com', key))
  })

  it('formats fingerprints like ssh-keygen -l', () => {
    const expected =
      'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '')
    expect(fingerprintSha256(key)).toBe(expected)
  })

  describe('createHostVerifier', () => {
    it('returns true for a known key', () => {
      write(line('example.com', key))
      const { hostVerifier, takeError } = createHostVerifier({
        host: 'example.com',
        knownHostsPath,
      })
      expect(hostVerifier(key)).toBe(true)
      expect(takeError()).toBeUndefined()
    })

    it('returns false and keeps the reason for an unknown key', () => {
      const { hostVerifier, takeError } = createHostVerifier({
        host: 'example.com',
        knownHostsPath,
      })
      expect(hostVerifier(key)).toBe(false)
      expect(takeError()).toEqual(expect.objectContaining({ reason: 'unknown' }))
    })
  })
})
