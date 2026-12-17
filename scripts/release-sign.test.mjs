import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createPublicKey, verify } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { generateKeyPair, parseSigningKey, publicKeyOf, signBytes } from './release-sign.mjs'

const script = fileURLToPath(new URL('./release-sign.mjs', import.meta.url))
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

function verifies(data, signature, publicKey) {
  const key = createPublicKey({
    key: Buffer.concat([SPKI_PREFIX, Buffer.from(publicKey, 'base64')]),
    format: 'der',
    type: 'spki',
  })
  return verify(null, data, key, Buffer.from(signature, 'base64'))
}

test('a generated key pair signs data its public key verifies', () => {
  const { secret, publicKey } = generateKeyPair()
  assert.equal(Buffer.from(secret, 'base64').length, 32)
  assert.equal(Buffer.from(publicKey, 'base64').length, 32)
  const key = parseSigningKey(secret)
  assert.equal(publicKeyOf(key), publicKey)
  const signature = signBytes(Buffer.from('zip bytes'), key)
  assert.equal(Buffer.from(signature, 'base64').length, 64)
  assert.ok(verifies(Buffer.from('zip bytes'), signature, publicKey))
  assert.ok(!verifies(Buffer.from('other bytes'), signature, publicKey))
})

test('matches the RFC 8032 Ed25519 test vector 1 (empty message)', () => {
  const seed = Buffer.from(
    '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
    'hex'
  )
  const key = parseSigningKey(seed.toString('base64'))
  assert.equal(
    Buffer.from(publicKeyOf(key), 'base64').toString('hex'),
    'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a'
  )
  assert.equal(
    Buffer.from(signBytes(Buffer.alloc(0), key), 'base64').toString('hex'),
    'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b'
  )
})

test('accepts a 64-byte libsodium secret key and rejects other keys', () => {
  const { secret, publicKey } = generateKeyPair()
  const sodium = Buffer.concat([Buffer.from(secret, 'base64'), Buffer.from(publicKey, 'base64')])
  assert.equal(publicKeyOf(parseSigningKey(sodium.toString('base64'))), publicKey)

  const other = Buffer.from(generateKeyPair().publicKey, 'base64')
  const mismatched = Buffer.concat([Buffer.from(secret, 'base64'), other]).toString('base64')
  assert.throws(() => parseSigningKey(mismatched), /does not hold its own public key/)
  assert.throws(() => parseSigningKey(''), /32-byte seed/)
  assert.throws(() => parseSigningKey(undefined), /32-byte seed/)
  assert.throws(() => parseSigningKey(Buffer.alloc(16).toString('base64')), /32-byte seed/)
})

test('sign writes <file>.sig and never prints the private key', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'release-sign-'))
  try {
    const zip = path.join(dir, 'theme.zip')
    writeFileSync(zip, 'PK pretend zip')
    const { secret, publicKey } = generateKeyPair()
    const out = execFileSync(process.execPath, [script, 'sign', zip], {
      env: { ...process.env, STRATAWP_RELEASE_SIGNING_KEY: secret },
      encoding: 'utf8',
    })
    assert.ok(!out.includes(secret))
    assert.ok(out.includes(publicKey))
    const signature = readFileSync(`${zip}.sig`, 'utf8').trim()
    assert.ok(verifies(readFileSync(zip), signature, publicKey))

    const missing = spawnSync(process.execPath, [script, 'sign', zip], {
      env: { ...process.env, STRATAWP_RELEASE_SIGNING_KEY: '' },
      encoding: 'utf8',
    })
    assert.equal(missing.status, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
