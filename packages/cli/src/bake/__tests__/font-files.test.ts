import { describe, expect, it, vi } from 'vitest'
import { BakeError } from '../errors'
import {
  FONT_FILE_CAP,
  FONT_TOTAL_CAP,
  buildFontFilesCode,
  downloadFont,
  readSiteFontFiles,
} from '../font-files'
import type { BakeEnvironment } from '../environment'
import type { EnvironmentConfig } from '../../utils/deploy-config'

const env: BakeEnvironment = { name: 'local', kind: 'local', wpCli: ['wp'] }
const wrap = (data: unknown) =>
  `noise\n<<<STRATAWP-FONTS>>>${JSON.stringify(data)}<<<END-STRATAWP-FONTS>>>\n`

describe('buildFontFilesCode', () => {
  it('embeds the file names as string literals', () => {
    const code = buildFontFilesCode(['a.woff2'])
    expect(code).toContain('"a.woff2"')
    expect(code).toContain('wp_get_font_dir')
    expect(code).toContain('realpath')
    expect(code).toContain('$stratawp_size = filesize( $stratawp_real );')
    expect(code).toContain(`$stratawp_size > ${FONT_FILE_CAP}`)
    expect(code).not.toContain('<<<STRATAWP-FONTS>>>')
    expect(code).not.toMatch(/wp_insert_post|update_option|file_put_contents|unlink/)
  })

  it('checks each size before reading and stops at the run budget', () => {
    expect(buildFontFilesCode(['a.woff2'])).toContain(`$stratawp_budget = ${FONT_TOTAL_CAP};`)
    const code = buildFontFilesCode(['a.woff2'], 1234)
    expect(code).toContain('$stratawp_budget = 1234;')
    expect(code).toContain("'too-large'")
    expect(code).toContain("'over-budget'")
    // The size check comes before the read.
    expect(code.indexOf('$stratawp_budget')).toBeLessThan(code.indexOf('file_get_contents'))
  })

  it('refuses a budget that is not a whole number of bytes', () => {
    expect(() => buildFontFilesCode(['a.woff2'], 1.5)).toThrow(BakeError)
  })

  it('refuses names outside the basename pattern', () => {
    for (const name of ['../x', 'a/b', 'a b', '', 'x"; system("id"); "']) {
      expect(() => buildFontFilesCode([name])).toThrow(BakeError)
    }
  })
})

describe('readSiteFontFiles', () => {
  it('throws before running anything for an unsafe name', async () => {
    const exec = vi.fn()
    await expect(readSiteFontFiles(env, ['../x'], { exec })).rejects.toThrow(BakeError)
    await expect(readSiteFontFiles(env, ['a/b'], { exec })).rejects.toThrow(BakeError)
    expect(exec).not.toHaveBeenCalled()
  })

  it('returns bytes for a file and an Error for a missing one', async () => {
    const exec = vi.fn().mockResolvedValue(wrap({ 'a.woff2': 'AAEC', 'b.woff2': null }))
    const result = await readSiteFontFiles(env, ['a.woff2', 'b.woff2'], { exec })
    expect(result.get('a.woff2')).toEqual(Buffer.from([0, 1, 2]))
    const missing = result.get('b.woff2')
    expect(missing).toBeInstanceOf(Error)
    expect((missing as Error).message).toContain('b.woff2')
  })

  it('gives an Error for a file the script did not report', async () => {
    const exec = vi.fn().mockResolvedValue(wrap({}))
    const result = await readSiteFontFiles(env, ['a.woff2'], { exec })
    expect(result.get('a.woff2')).toBeInstanceOf(Error)
  })

  it('gives an Error for a file over the cap', async () => {
    const big = Buffer.alloc(FONT_FILE_CAP + 1).toString('base64')
    const exec = vi.fn().mockResolvedValue(wrap({ 'a.woff2': big }))
    const result = await readSiteFontFiles(env, ['a.woff2'], { exec })
    expect((result.get('a.woff2') as Error).message).toMatch(/a\.woff2.*larger/)
  })

  it('reports a file over the per-file cap as too large, not as missing', async () => {
    const exec = vi
      .fn()
      .mockResolvedValue(wrap({ 'a.woff2': { error: 'too-large', size: FONT_FILE_CAP + 1 } }))
    const result = await readSiteFontFiles(env, ['a.woff2'], { exec })
    const error = result.get('a.woff2') as Error
    expect(error.message).toMatch(/a\.woff2.*larger than 5 MiB/)
    expect(error.message).not.toMatch(/not found/)
  })

  it('reports files past the run budget as over the limit', async () => {
    const exec = vi
      .fn()
      .mockResolvedValue(wrap({ 'a.woff2': 'AAEC', 'b.woff2': { error: 'over-budget' } }))
    const result = await readSiteFontFiles(env, ['a.woff2', 'b.woff2'], { exec })
    expect(result.get('a.woff2')).toEqual(Buffer.from([0, 1, 2]))
    expect((result.get('b.woff2') as Error).message).toMatch(/font limit for one run/)
  })

  it('runs nothing for an empty list', async () => {
    const exec = vi.fn()
    expect((await readSiteFontFiles(env, [], { exec })).size).toBe(0)
    expect(exec).not.toHaveBeenCalled()
  })

  it('throws a BakeError when the output has no markers', async () => {
    const exec = vi.fn().mockResolvedValue('Error: nope')
    await expect(readSiteFontFiles(env, ['a.woff2'], { exec })).rejects.toThrow(BakeError)
  })

  it('throws a BakeError when the script fails', async () => {
    const exec = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('x'), { stderr: 'Error: no WordPress' }))
    await expect(readSiteFontFiles(env, ['a.woff2'], { exec })).rejects.toThrow(/no WordPress/)
  })

  it('runs over ssh through runRemote', async () => {
    const runRemote = vi.fn().mockResolvedValue(wrap({ 'a.woff2': 'AAEC' }))
    const config = { type: 'ssh', host: 'example.com' } as unknown as EnvironmentConfig
    const result = await readSiteFontFiles(
      { name: 'production', kind: 'ssh', config },
      ['a.woff2'],
      { runRemote }
    )
    expect(runRemote.mock.calls[0][1].startsWith("wp eval '")).toBe(true)
    expect(result.get('a.woff2')).toEqual(Buffer.from([0, 1, 2]))
  })
})

const response = (body: Uint8Array | string, init: ResponseInit = {}) =>
  new Response(body as BodyInit, { status: 200, ...init })

describe('downloadFont', () => {
  const url = 'https://fonts.example.com/x.woff2'

  it('returns the bytes', async () => {
    const fetchStub = vi.fn().mockResolvedValue(response(new Uint8Array([1, 2, 3])))
    expect(await downloadFont(url, { fetch: fetchStub as never })).toEqual(Buffer.from([1, 2, 3]))
    const [, init] = fetchStub.mock.calls[0]
    expect(init.credentials).toBe('omit')
    expect(init.redirect).toBe('manual')
  })

  it('follows an https to https redirect', async () => {
    const fetchStub = vi
      .fn()
      .mockResolvedValueOnce(response('', { status: 302, headers: { location: '/y.woff2' } }))
      .mockResolvedValueOnce(response(new Uint8Array([9])))
    expect(await downloadFont(url, { fetch: fetchStub as never })).toEqual(Buffer.from([9]))
    expect(fetchStub.mock.calls[1][0]).toBe('https://fonts.example.com/y.woff2')
  })

  it('refuses an https to http redirect', async () => {
    const fetchStub = vi
      .fn()
      .mockResolvedValueOnce(
        response('', { status: 301, headers: { location: 'http://fonts.example.com/x.woff2' } })
      )
    const err = await downloadFont(url, { fetch: fetchStub as never }).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toContain(url)
    expect(fetchStub).toHaveBeenCalledTimes(1)
  })

  it('stops after too many redirects', async () => {
    const fetchStub = vi
      .fn()
      .mockImplementation(async () => response('', { status: 302, headers: { location: '/loop' } }))
    await expect(downloadFont(url, { fetch: fetchStub as never })).rejects.toThrow(/redirected/)
  })

  it('refuses anything but https', async () => {
    const fetchStub = vi.fn()
    const err = await downloadFont('http://fonts.example.com/x.woff2', {
      fetch: fetchStub as never,
    }).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toContain('http://fonts.example.com/x.woff2')
    expect(fetchStub).not.toHaveBeenCalled()
    await expect(downloadFont('not a url', { fetch: fetchStub as never })).rejects.toThrow(
      BakeError
    )
  })

  it('throws for a body over the cap, naming the URL', async () => {
    const fetchStub = vi.fn().mockResolvedValue(response(new Uint8Array(FONT_FILE_CAP + 1)))
    const err = await downloadFont(url, { fetch: fetchStub as never }).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toContain(url)
  })

  it('throws early when content-length is over the cap', async () => {
    const fetchStub = vi
      .fn()
      .mockResolvedValue(
        response(new Uint8Array(1), { headers: { 'content-length': String(FONT_FILE_CAP + 1) } })
      )
    await expect(downloadFont(url, { fetch: fetchStub as never })).rejects.toThrow(url)
  })

  it('throws for a non-2xx status, naming the URL', async () => {
    const fetchStub = vi.fn().mockResolvedValue(response('no', { status: 404 }))
    const err = await downloadFont(url, { fetch: fetchStub as never }).catch((e) => e)
    expect(err).toBeInstanceOf(BakeError)
    expect(err.message).toContain(url)
    expect(err.message).toContain('404')
  })

  it('throws a BakeError naming the URL when the request fails', async () => {
    const fetchStub = vi.fn().mockRejectedValue(new Error('boom'))
    await expect(downloadFont(url, { fetch: fetchStub as never })).rejects.toThrow(url)
  })
})
