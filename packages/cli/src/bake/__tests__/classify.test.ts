import { describe, expect, it } from 'vitest'
import { classifyItem } from '../classify'
import { sha256, normalise } from '../hash'
import { stylesDbHash, stylesFileHash, userStyles } from '../styles'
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

  describe('extra cases', () => {
    it('neither changed with differing contents uses the manifest path', () => {
      const c = classifyItem({
        ...base,
        dbContent: 'base',
        fileContent: 'base but edited',
        manifestItem: item({ fileHash: h('base but edited') }),
      })
      expect(c).toMatchObject({ status: 'in-step', basis: 'manifest' })
    })

    it('a copy the file was kept over is in step while queued, and a conflict once it is back', () => {
      const input = {
        ...base,
        dbContent: 'base',
        fileContent: 'kept',
        manifestItem: item({ fileHash: h('kept'), resolution: 'clear' }),
      }
      expect(classifyItem({ ...input, clearQueued: true }).status).toBe('in-step')
      expect(classifyItem(input)).toMatchObject({
        status: 'conflict',
        basis: 'manifest',
        reason: 'database copy is back since it was cleared',
      })
    })

    it('a recorded null fileHash with a file now present is a file change', () => {
      const c = classifyItem({
        ...base,
        dbContent: 'base',
        fileContent: 'new file',
        manifestItem: item({ fileHash: null }),
      })
      expect(c).toMatchObject({ status: 'clear', basis: 'manifest' })
    })

    it('overrides can give clear and conflict', () => {
      const m = item({ dbHash: 'd1', fileHash: 'f1' })
      const common = { ...base, dbContent: 'same', fileContent: 'same', manifestItem: m }
      expect(classifyItem({ ...common, dbHash: 'd1', fileHash: 'f2' }).status).toBe('clear')
      expect(classifyItem({ ...common, dbHash: 'd2', fileHash: 'f2' }).status).toBe('conflict')
    })

    it('does not take the equal shortcut when overrides are given', () => {
      const c = classifyItem({
        ...base,
        dbContent: 'placeholder',
        fileContent: 'placeholder',
        dbHash: 'd2',
        fileHash: 'f2',
        manifestItem: item({ dbHash: 'd1', fileHash: 'f1' }),
      })
      expect(c.status).toBe('conflict')
    })

    it('a second customised leaf theme.json already defines is bake, not conflict', () => {
      const theme = {
        settings: {},
        styles: { color: { text: '#222' }, typography: { fontSize: '1rem' } },
      }
      const before = userStyles(JSON.stringify({ styles: { color: { text: '#222' } } }))!
      const after = userStyles(
        JSON.stringify({ styles: { color: { text: '#222' }, typography: { fontSize: '1rem' } } })
      )!
      const c = classifyItem({
        ...base,
        dbContent: 'x',
        fileContent: 'y',
        dbHash: stylesDbHash(after),
        fileHash: stylesFileHash(theme),
        manifestItem: item({ dbHash: stylesDbHash(before), fileHash: stylesFileHash(theme) }),
      })
      expect(c.status).toBe('bake')
    })

    it('a date without an offset is unreadable and a conflict', () => {
      for (const [db, file] of [
        ['2026-01-01T00:00:00', '2026-02-01T00:00:00Z'],
        ['2026-01-01T00:00:00Z', '2026-02-01T00:00:00'],
      ]) {
        const c = classifyItem({
          dbContent: 'x',
          fileContent: 'y',
          dbModifiedGmt: db,
          fileCommittedAt: file,
        })
        expect(c).toMatchObject({ status: 'conflict', reason: 'a date could not be read' })
      }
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
