import { describe, expect, it, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { fetchFontBytes, readExistingFonts } from '../font-fetch'
import type { FontPlan } from '../fonts'
import type { BakeEnvironment } from '../environment'

const env = { name: 'local' } as BakeEnvironment
const plan = (copies: FontPlan['copies']): FontPlan => ({
  families: [],
  copies,
  unused: [],
  flags: [],
  themeSources: [],
  used: [],
})

describe('fetchFontBytes', () => {
  it('stops at the run cap: the copy that would pass it and later ones get an Error', async () => {
    const download = vi.fn(async () => Buffer.alloc(6))
    const result = await fetchFontBytes(
      env,
      plan([
        { relPath: 'assets/fonts/a.woff2', from: { url: 'https://x.example/a.woff2' } },
        { relPath: 'assets/fonts/b.woff2', from: { url: 'https://x.example/b.woff2' } },
        { relPath: 'assets/fonts/c.woff2', from: { url: 'https://x.example/c.woff2' } },
      ]),
      { downloadFont: download, totalCap: 10 }
    )
    expect(result.get('assets/fonts/a.woff2')).toBeInstanceOf(Buffer)
    expect(result.get('assets/fonts/b.woff2')).toBeInstanceOf(Error)
    expect(result.get('assets/fonts/c.woff2')).toBeInstanceOf(Error)
    expect(download).toHaveBeenCalledTimes(2)
    expect((result.get('assets/fonts/c.woff2') as Error).message).toMatch(/limit/)
  })

  it('turns a failed site read into an Error per site copy and keeps downloading', async () => {
    const result = await fetchFontBytes(
      env,
      plan([
        { relPath: 'assets/fonts/a.woff2', from: { site: 'a.woff2' } },
        { relPath: 'assets/fonts/b.woff2', from: { url: 'https://x.example/b.woff2' } },
      ]),
      {
        readSiteFontFiles: async () => {
          throw new Error('script failed')
        },
        downloadFont: async () => Buffer.from('ok'),
      }
    )
    expect((result.get('assets/fonts/a.woff2') as Error).message).toBe('script failed')
    expect(result.get('assets/fonts/b.woff2')).toEqual(Buffer.from('ok'))
  })

  it('passes the run cap to the site read, so the site stops before sending too much', async () => {
    const read = vi.fn(async () => new Map<string, Buffer | Error>([['a.woff2', Buffer.alloc(4)]]))
    await fetchFontBytes(
      env,
      plan([{ relPath: 'assets/fonts/a.woff2', from: { site: 'a.woff2' } }]),
      {
        readSiteFontFiles: read,
        totalCap: 10,
      }
    )
    expect(read).toHaveBeenCalledWith(env, ['a.woff2'], {}, 10)
  })
})

describe('readExistingFonts', () => {
  it('reads only the targets that exist', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'font-fetch-'))
    fs.outputFileSync(path.join(dir, 'assets/fonts/a.woff2'), 'bytes')
    const found = await readExistingFonts(
      dir,
      plan([
        { relPath: 'assets/fonts/a.woff2', from: { site: 'a.woff2' } },
        { relPath: 'assets/fonts/b.woff2', from: { site: 'b.woff2' } },
      ])
    )
    expect([...found.keys()]).toEqual(['assets/fonts/a.woff2'])
    fs.removeSync(dir)
  })
})
