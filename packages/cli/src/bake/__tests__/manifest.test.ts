import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import {
  MANIFEST_FILE,
  cancelClear,
  emptyManifest,
  queueClear,
  readManifest,
  recordItem,
  recordMenu,
  serializeManifest,
  setOpenFlags,
} from '../manifest'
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

  it('accepts open flags with or without detail', async () => {
    const m = {
      version: 1,
      environments: {
        local: {
          items: {},
          menus: {},
          pendingClear: [],
          openFlags: [
            { key: 'part:header', kind: 'menu', line: 1 },
            { key: 'part:header', kind: 'image', line: 2, detail: 'image 4' },
          ],
        },
      },
    }
    await fs.writeJSON(path.join(dir, MANIFEST_FILE), m)
    expect(await readManifest(dir)).toEqual(m)
  })

  it('reads a valid manifest', async () => {
    const m = { version: 1, environments: {} }
    await fs.writeJSON(path.join(dir, MANIFEST_FILE), m)
    expect(await readManifest(dir)).toEqual(m)
  })
})

describe('manifest updates', () => {
  const item = {
    dbHash: 'd1',
    fileHash: 'f1',
    bakedAt: '2026-12-13T00:00:00.000Z',
    resolution: 'bake' as const,
  }

  it('round-trips a serialised manifest through readManifest', async () => {
    const m = recordItem(emptyManifest(), 'production', 'template:page', item)
    const text = serializeManifest(m)
    expect(text.endsWith('\n')).toBe(true)
    expect(text).toContain('\n  "environments"')
    await fs.writeFile(path.join(dir, MANIFEST_FILE), text)
    expect(await readManifest(dir)).toEqual(m)
  })

  it('creates a missing environment with empty collections', () => {
    const m = recordItem(emptyManifest(), 'production', 'template:page', item)
    expect(m.environments.production).toEqual({
      items: { 'template:page': item },
      menus: {},
      pendingClear: [],
      openFlags: [],
    })
  })

  it('serialises with keys sorted recursively and array order kept', () => {
    let m = recordMenu(emptyManifest(), 'b', 1, 'h', 'z.html')
    m = recordMenu(m, 'b', 1, 'h', 'a.html')
    m = recordItem(m, 'a', 'k', item)
    const text = serializeManifest(m)
    expect(text.indexOf('"a"')).toBeLessThan(text.indexOf('"b"'))
    expect(JSON.parse(text).environments.b.menus['1'].inlinedInto).toEqual(['z.html', 'a.html'])
  })

  it('queueClear twice leaves one entry with the latest hash', () => {
    let m = queueClear(emptyManifest(), 'production', 'template:page', 'h1')
    m = queueClear(m, 'production', 'template:page', 'h2')
    expect(m.environments.production.pendingClear).toEqual([{ key: 'template:page', dbHash: 'h2' }])
  })

  it('recordMenu twice with the same file keeps one inlinedInto entry', () => {
    let m = recordMenu(emptyManifest(), 'production', 12, 'h1', 'parts/header.html')
    m = recordMenu(m, 'production', 12, 'h2', 'parts/header.html')
    expect(m.environments.production.menus['12']).toEqual({
      hash: 'h2',
      inlinedInto: ['parts/header.html'],
    })
  })

  it('setOpenFlags replaces that key flags, keeps their detail, and [] removes them', () => {
    let m = setOpenFlags(emptyManifest(), 'production', 'a', [
      { kind: 'menu', line: 3, detail: 'menu 12 not found on the site' },
    ])
    m = setOpenFlags(m, 'production', 'b', [{ kind: 'x', line: 1, detail: 'd' }])
    m = setOpenFlags(m, 'production', 'a', [{ kind: 'menu', line: 9, detail: 'menu 7' }])
    expect(m.environments.production.openFlags).toEqual([
      { key: 'b', kind: 'x', line: 1, detail: 'd' },
      { key: 'a', kind: 'menu', line: 9, detail: 'menu 7' },
    ])
    m = setOpenFlags(m, 'production', 'a', [])
    expect(m.environments.production.openFlags).toEqual([
      { key: 'b', kind: 'x', line: 1, detail: 'd' },
    ])
  })

  it('cancelClear removes only that key from pendingClear', () => {
    let m = queueClear(emptyManifest(), 'production', 'template:page', 'h1')
    m = queueClear(m, 'production', 'part:header', 'h2')
    m = queueClear(m, 'staging', 'template:page', 'h3')
    m = cancelClear(m, 'production', 'template:page')
    expect(m.environments.production.pendingClear).toEqual([{ key: 'part:header', dbHash: 'h2' }])
    expect(m.environments.staging.pendingClear).toEqual([{ key: 'template:page', dbHash: 'h3' }])
    expect(cancelClear(m, 'production', 'missing')).toEqual(m)
  })

  it('never mutates its input', () => {
    const base = recordItem(emptyManifest(), 'production', 'k', item)
    const copy = structuredClone(base)
    recordItem(base, 'production', 'k2', item)
    queueClear(base, 'production', 'k', 'h')
    recordMenu(base, 'production', 1, 'h', 'f')
    setOpenFlags(base, 'production', 'k', [{ kind: 'a', line: 1, detail: 'd' }])
    cancelClear(base, 'production', 'k')
    expect(base).toEqual(copy)
  })
})
