import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { MANIFEST_FILE, readManifest } from '../manifest'
import { BakeError } from '../errors'

let dir: string
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bake-manifest-'))
})
afterEach(async () => {
  await fs.remove(dir)
})

describe('readManifest', () => {
  it('returns null when the file does not exist', async () => {
    expect(await readManifest(dir)).toBeNull()
  })

  it('throws a BakeError naming the file for bad JSON', async () => {
    await fs.writeFile(path.join(dir, MANIFEST_FILE), '{bad')
    const err = await readManifest(dir).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toMatch(/\.stratawp-bake\.json.*JSON/)
  })

  it('throws for an unknown version', async () => {
    await fs.writeFile(path.join(dir, MANIFEST_FILE), '{"version":2}')
    await expect(readManifest(dir)).rejects.toThrow(/version 2/)
  })

  it.each([
    ['{"version":1}', /\.stratawp-bake\.json.*environments/],
    ['{"version":1,"environments":[]}', /\.stratawp-bake\.json.*environments/],
    ['{}', /\.stratawp-bake\.json has no version/],
    ['{"version":1,"environments":{"local":{"items":[]}}}', /items.*local/],
  ])('rejects the malformed manifest %s', async (body, re) => {
    await fs.writeFile(path.join(dir, MANIFEST_FILE), body)
    const err = await readManifest(dir).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toMatch(re)
  })

  it('reads a valid manifest', async () => {
    const m = { version: 1, environments: {} }
    await fs.writeJSON(path.join(dir, MANIFEST_FILE), m)
    expect(await readManifest(dir)).toEqual(m)
  })
})
