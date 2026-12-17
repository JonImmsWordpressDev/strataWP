#!/usr/bin/env node
/**
 * Ed25519 release signing for the Updates component (packages/core).
 *
 *   node scripts/release-sign.mjs keygen       print a new key pair
 *   node scripts/release-sign.mjs sign <zip>   write <zip>.sig
 *
 * `sign` reads the private key from STRATAWP_RELEASE_SIGNING_KEY: base64 of the
 * 32-byte seed `keygen` prints, or of a 64-byte libsodium secret key
 * (seed + public key). The `.sig` file is the base64 detached signature of the
 * zip, which Updates.php checks with sodium_crypto_sign_verify_detached.
 * The private key is never printed.
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// DER prefixes of an Ed25519 PKCS#8 private key and SPKI public key; the raw key follows.
const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex')
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

/**
 * The Ed25519 private key in a base64 secret: a 32-byte seed, or a 64-byte
 * libsodium secret key whose second half must be the seed's public key.
 */
export function parseSigningKey(secret) {
  const raw = Buffer.from(String(secret ?? '').trim(), 'base64')
  if (raw.length !== 32 && raw.length !== 64) {
    throw new Error('the signing key must be base64 of a 32-byte seed or a 64-byte secret key')
  }
  const key = createPrivateKey({
    key: Buffer.concat([PKCS8_PREFIX, raw.subarray(0, 32)]),
    format: 'der',
    type: 'pkcs8',
  })
  if (raw.length === 64 && !publicKeyBytes(key).equals(raw.subarray(32))) {
    throw new Error('the 64-byte signing key does not hold its own public key')
  }
  return key
}

function publicKeyBytes(privateKey) {
  const der = createPublicKey(privateKey).export({ format: 'der', type: 'spki' })
  return der.subarray(SPKI_PREFIX.length)
}

/** Base64 of the raw 32-byte public key, the form Updates.php takes. */
export function publicKeyOf(privateKey) {
  return publicKeyBytes(privateKey).toString('base64')
}

/** Base64 detached Ed25519 signature of `data`. */
export function signBytes(data, privateKey) {
  return sign(null, data, privateKey).toString('base64')
}

/** A new key pair: `secret` (base64 seed) for the repo secret, `publicKey` for the theme. */
export function generateKeyPair() {
  const { privateKey } = generateKeyPairSync('ed25519')
  const der = privateKey.export({ format: 'der', type: 'pkcs8' })
  return {
    secret: der.subarray(PKCS8_PREFIX.length).toString('base64'),
    publicKey: publicKeyOf(privateKey),
  }
}

function main([command, file]) {
  if (command === 'keygen') {
    const { secret, publicKey } = generateKeyPair()
    console.log(
      `Public key (pass to Updates, or the stratawp_update_public_key filter):\n${publicKey}`
    )
    console.log(
      `\nPrivate key (store as the STRATAWP_RELEASE_SIGNING_KEY secret, nowhere else):\n${secret}`
    )
    return 0
  }
  if (command === 'sign' && file) {
    const key = parseSigningKey(process.env.STRATAWP_RELEASE_SIGNING_KEY)
    writeFileSync(`${file}.sig`, `${signBytes(readFileSync(file), key)}\n`)
    console.log(`Wrote ${file}.sig (public key ${publicKeyOf(key)})`)
    return 0
  }
  console.error('Usage: release-sign.mjs keygen | sign <file>')
  return 2
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    console.error(`release-sign: ${error.message}`)
    process.exitCode = 1
  }
}
