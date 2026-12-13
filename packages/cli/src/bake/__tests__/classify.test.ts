import { describe, expect, it } from 'vitest'
import { classifyItem } from '../classify'
import { sha256, normalise } from '../hash'
import type { ManifestItem } from '../manifest'

const h = (s: string) => sha256(normalise(s))
const item = (over: Partial<ManifestItem> = {}): ManifestItem => ({
  dbHash: h('base'),
  fileHash: h('base'),
  bakedAt: '2026-01-01T00:00:00Z',
  resolution: 'bake',
  ...over,
})
const base = { dbModifiedGmt: '2026-08-09T19:38:05Z', fileCommittedAt: '2026-11-19T10:00:00Z' }

describe('classifyItem', () => {
  it('equal content is in-step', () => {
    const c = classifyItem({ ...base, dbContent: 'x', fileContent: 'x' })
    expect(c).toMatchObject({ status: 'in-step', basis: 'equal', suggested: false })
  })

  it('ignores CRLF-only differences', () => {
    const c = classifyItem({ ...base, dbContent: 'a\r\nb\r\n', fileContent: 'a\nb' })
    expect(c).toMatchObject({ status: 'in-step', basis: 'equal' })
  })

  describe('with a manifest entry', () => {
    it('neither changed is in-step', () => {
      const c = classifyItem({
        ...base,
        dbContent: 'base',
        fileContent: 'base ',
        manifestItem: item(),
      })
      expect(c).toMatchObject({ status: 'in-step', basis: 'equal' })
      const d = classifyItem({
        ...base,
        dbContent: 'base',
        fileContent: 'other',
        manifestItem: item({ fileHash: h('other') }),
      })
      expect(d).toMatchObject({ status: 'in-step', basis: 'manifest', suggested: false })
    })

    it('neither changed with skip resolution is skipped', () => {
      const c = classifyItem({
        ...base,
        dbContent: 'base',
        fileContent: 'other',
        manifestItem: item({ fileHash: h('other'), resolution: 'skip' }),
      })
      expect(c).toMatchObject({ status: 'skipped', basis: 'manifest', suggested: false })
    })

    it('only the database changed is bake', () => {
      const c = classifyItem({
        ...base,
        dbContent: 'new',
        fileContent: 'base',
        manifestItem: item(),
      })
      expect(c).toMatchObject({
        status: 'bake',
        basis: 'manifest',
        suggested: false,
        reason: 'database changed since last bake',
      })
    })

    it('only the file changed is clear', () => {
      const c = classifyItem({
        ...base,
        dbContent: 'base',
        fileContent: 'new',
        manifestItem: item(),
      })
      expect(c).toMatchObject({ status: 'clear', basis: 'manifest', suggested: false })
      expect(c.reason).toBe('file changed since last bake')
    })

    it('both changed is conflict', () => {
      const c = classifyItem({ ...base, dbContent: 'n1', fileContent: 'n2', manifestItem: item() })
      expect(c).toMatchObject({ status: 'conflict', basis: 'manifest', suggested: false })
      expect(c.reason).toBe('both changed since last bake')
    })

    it('a missing file counts as changed when the manifest recorded one', () => {
      const c = classifyItem({
        ...base,
        dbContent: 'base',
        fileContent: null,
        manifestItem: item(),
      })
      expect(c.status).toBe('clear')
    })

    it('uses hash overrides', () => {
      const c = classifyItem({
        ...base,
        dbContent: 'ignored',
        fileContent: 'ignored too',
        dbHash: 'd2',
        fileHash: 'f1',
        manifestItem: item({ dbHash: 'd1', fileHash: 'f1' }),
      })
      expect(c).toMatchObject({ status: 'bake', basis: 'manifest' })
    })
  })

  describe('first contact', () => {
    it('no file is bake, suggested', () => {
      const c = classifyItem({ ...base, dbContent: 'x', fileContent: null })
      expect(c).toMatchObject({
        status: 'bake',
        basis: 'first-contact',
        suggested: true,
        reason: 'new in the Site Editor',
      })
    })

    it('no commit date is conflict', () => {
      const c = classifyItem({ ...base, dbContent: 'x', fileContent: 'y', fileCommittedAt: null })
      expect(c).toMatchObject({
        status: 'conflict',
        basis: 'first-contact',
        suggested: false,
        reason: 'file has no commit date',
      })
    })

    it('older database copy is clear, suggested', () => {
      const c = classifyItem({
        dbContent: 'x',
        fileContent: 'y',
        dbModifiedGmt: '2026-08-09T19:38:05Z',
        fileCommittedAt: '2026-11-19T10:00:00Z',
      })
      expect(c).toMatchObject({ status: 'clear', basis: 'first-contact', suggested: true })
    })

    it('newer database copy is bake, suggested', () => {
      const c = classifyItem({
        dbContent: 'x',
        fileContent: 'y',
        dbModifiedGmt: '2025-07-08T23:00:12Z',
        fileCommittedAt: '2025-06-28T12:00:00Z',
      })
      expect(c).toMatchObject({ status: 'bake', basis: 'first-contact', suggested: true })
    })

    it('equal instants are conflict, compared as instants', () => {
      const c = classifyItem({
        dbContent: 'x',
        fileContent: 'y',
        dbModifiedGmt: '2026-01-01T00:00:00Z',
        fileCommittedAt: '2026-01-01T02:00:00+02:00',
      })
      expect(c).toMatchObject({ status: 'conflict', basis: 'first-contact', suggested: false })
    })
  })
})
