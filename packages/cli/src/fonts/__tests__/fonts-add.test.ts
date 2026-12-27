import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fontsAddCommand } from '../../commands/fonts'
import {
  addFontFamily,
  css2Url,
  familySlug,
  licenceCandidates,
  parseFontRequest,
  parseGoogleCss,
  planFontFiles,
} from '../google'
import { WOFF2_USER_AGENT } from '../add'

const face = (subset: string, style: string, weight: string, url: string) =>
  `/* ${subset} */
@font-face {
  font-family: 'Fam';
  font-style: ${style};
  font-weight: ${weight};
  font-display: swap;
  src: url(${url}) format('woff2');
  unicode-range: U+${subset === 'latin' ? '0000-00FF' : '0100-02BA'};
}
`

const G = 'https://fonts.gstatic.com/s/fam/v1'

// A variable family: both weights of a subset share one file.
const VARIABLE_CSS =
  face('latin-ext', 'normal', '400', `${G}/ext.woff2`) +
  face('latin', 'normal', '400', `${G}/latin.woff2`) +
  face('latin-ext', 'normal', '700', `${G}/ext.woff2`) +
  face('latin', 'normal', '700', `${G}/latin.woff2`)

// A static family: one file per weight and style.
const STATIC_CSS =
  face('latin', 'italic', '400', `${G}/latin-400i.woff2`) +
  face('latin', 'normal', '400', `${G}/latin-400.woff2`) +
  face('latin', 'normal', '700', `${G}/latin-700.woff2`)

describe('parseFontRequest', () => {
  it('defaults to 400 and 700, normal, latin', () => {
    expect(parseFontRequest('  Playfair   Display ')).toEqual({
      family: 'Playfair Display',
      weights: [400, 700],
      styles: ['normal'],
      subsets: ['latin'],
    })
  })

  it('sorts weights, orders styles and drops duplicates', () => {
    const request = parseFontRequest('Inter', {
      weights: '700, 400,700',
      styles: 'italic,normal',
      subsets: 'latin,latin-ext',
    })
    expect(request.weights).toEqual([400, 700])
    expect(request.styles).toEqual(['normal', 'italic'])
    expect(request.subsets).toEqual(['latin', 'latin-ext'])
  })

  it.each([
    ['Inter;x', {}],
    ['../Inter', {}],
    ['Inter', { weights: 'bold' }],
    ['Inter', { weights: '2000' }],
    ['Inter', { styles: 'oblique' }],
    ['Inter', { subsets: 'Latin Ext' }],
  ])('refuses %s %o', (family, options) => {
    expect(() => parseFontRequest(family, options)).toThrow()
  })
})

describe('css2Url', () => {
  it('asks for every style and weight as ital,wght tuples', () => {
    const url = css2Url(
      parseFontRequest('Playfair Display', { weights: '400,700', styles: 'normal,italic' })
    )
    expect(url).toBe(
      'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400;1,700&display=swap'
    )
  })
})

describe('parseGoogleCss and planFontFiles', () => {
  it('reads the subset comment, style, weight, url and range of each rule', () => {
    expect(parseGoogleCss(face('latin', 'italic', '100 900', `${G}/a.woff2`))).toEqual([
      {
        subset: 'latin',
        style: 'italic',
        weight: '100 900',
        url: `${G}/a.woff2`,
        unicodeRange: 'U+0000-00FF',
      },
    ])
  })

  it('names a variable family <slug>.woff2 with a weight range, as core looks it up', () => {
    const request = parseFontRequest('Fam Sans')
    const plan = planFontFiles(request, parseGoogleCss(VARIABLE_CSS))
    expect(plan).toEqual([
      {
        file: 'fam-sans.woff2',
        url: `${G}/latin.woff2`,
        face: {
          fontDisplay: 'swap',
          fontFamily: 'Fam Sans',
          fontStyle: 'normal',
          fontWeight: '400 700',
          src: ['file:./assets/fonts/fam-sans.woff2'],
        },
      },
    ])
  })

  it('names static faces <slug>-<weight>[-italic].woff2', () => {
    const request = parseFontRequest('Fam', { styles: 'normal,italic', weights: '400,700' })
    const plan = planFontFiles({ ...request, weights: [400, 700] }, parseGoogleCss(STATIC_CSS))
    expect(plan.map((p) => [p.file, p.face.fontStyle, p.face.fontWeight])).toEqual([
      ['fam-400.woff2', 'normal', '400'],
      ['fam-700.woff2', 'normal', '700'],
      ['fam-400-italic.woff2', 'italic', '400'],
    ])
  })

  it('adds the subset to the name and a unicodeRange with more than one subset', () => {
    const request = parseFontRequest('Fam', { subsets: 'latin,latin-ext' })
    const plan = planFontFiles(request, parseGoogleCss(VARIABLE_CSS))
    expect(plan.map((p) => [p.file, p.face.unicodeRange])).toEqual([
      ['fam-latin.woff2', 'U+0000-00FF'],
      ['fam-latin-ext.woff2', 'U+0100-02BA'],
    ])
  })

  it('refuses a subset Google does not offer, and non-woff2 files', () => {
    expect(() =>
      planFontFiles(parseFontRequest('Fam', { subsets: 'greek' }), parseGoogleCss(VARIABLE_CSS))
    ).toThrow(/no "greek" subset.*latin-ext, latin/)
    expect(() =>
      planFontFiles(
        parseFontRequest('Fam'),
        parseGoogleCss(face('latin', 'normal', '400', `${G}/a.ttf`))
      )
    ).toThrow(/not a woff2/)
  })
})

describe('licenceCandidates', () => {
  it('looks in the ofl, apache and ufl folders of google/fonts', () => {
    expect(licenceCandidates('Playfair Display')).toEqual([
      'https://raw.githubusercontent.com/google/fonts/main/ofl/playfairdisplay/OFL.txt',
      'https://raw.githubusercontent.com/google/fonts/main/apache/playfairdisplay/LICENSE.txt',
      'https://raw.githubusercontent.com/google/fonts/main/ufl/playfairdisplay/UFL.txt',
    ])
  })
})

describe('addFontFamily', () => {
  const theFace = {
    fontDisplay: 'swap',
    fontFamily: 'Fam',
    fontStyle: 'normal' as const,
    fontWeight: '400 700',
    src: ['file:./assets/fonts/fam.woff2'],
  }
  const family = {
    name: 'Fam',
    slug: familySlug('Fam'),
    fontFamily: 'Fam, serif',
    fontFace: [theFace],
  }

  it('creates the list when theme.json has none, and is idempotent', () => {
    const once = addFontFamily('{\n  "version": 3\n}\n', family)
    expect(JSON.parse(once).settings.typography.fontFamilies).toEqual([
      { fontFace: [theFace], fontFamily: 'Fam, serif', name: 'Fam', slug: 'fam' },
    ])
    expect(addFontFamily(once, family)).toBe(once)
  })

  it('keeps an existing family name and other faces, and replaces a face with the same src', () => {
    const existing = {
      version: 3,
      settings: {
        typography: {
          fontFamilies: [
            {
              fontFamily: 'Fam, Georgia, serif',
              name: 'Body',
              slug: 'fam',
              fontFace: [
                {
                  fontFamily: 'Fam',
                  fontWeight: '900',
                  src: ['file:./assets/fonts/fam-900.woff2'],
                },
                { fontFamily: 'Fam', fontWeight: '400', src: ['file:./assets/fonts/fam.woff2'] },
              ],
            },
          ],
        },
      },
    }
    const out = JSON.parse(addFontFamily(JSON.stringify(existing, null, 2), family))
    const entry = out.settings.typography.fontFamilies[0]
    expect(entry.name).toBe('Body')
    expect(entry.fontFamily).toBe('Fam, Georgia, serif')
    expect(entry.fontFace).toEqual([
      existing.settings.typography.fontFamilies[0].fontFace[0],
      theFace,
    ])
  })
})

describe('fontsAddCommand', () => {
  let theme: string
  let out: string
  let requests: string[]
  let licenceStatus: Record<string, number>
  /** The family's google/fonts METADATA.pb, trimmed; null answers 404. */
  let metadata: string | null

  const FONT_BYTES = Buffer.from('wOF2-latin')

  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    requests.push(url)
    if (url.startsWith('https://fonts.googleapis.com/css2')) {
      expect(new Headers(init?.headers).get('User-Agent')).toBe(WOFF2_USER_AGENT)
      return new Response(VARIABLE_CSS, { status: 200 })
    }
    if (url.startsWith(G)) return new Response(FONT_BYTES, { status: 200 })
    if (url.endsWith('/METADATA.pb')) {
      return new Response(metadata ?? 'nope', { status: metadata === null ? 404 : 200 })
    }
    if (url.startsWith('https://raw.githubusercontent.com/')) {
      const kind = url.includes('/ofl/') ? 'ofl' : url.includes('/apache/') ? 'apache' : 'ufl'
      const status = licenceStatus[kind] ?? 404
      return new Response(status === 200 ? `${kind} licence text` : 'nope', { status })
    }
    return new Response('unexpected', { status: 500 })
  }) as typeof fetch

  const read = (rel: string) => fs.readFileSync(path.join(theme, rel), 'utf8')
  const run = (family: string, options = {}) =>
    fontsAddCommand(family, options, { cwd: theme, fetch: fakeFetch })

  beforeEach(() => {
    theme = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-fonts-add-'))
    fs.writeFileSync(
      path.join(theme, 'theme.json'),
      '{\n\t"version": 3,\n\t"settings": {\n\t\t"typography": {\n\t\t\t"fontFamilies": []\n\t\t}\n\t}\n}\n'
    )
    out = ''
    requests = []
    licenceStatus = { ofl: 200 }
    metadata = 'name: "Fam"\ndesigner: "Someone"\ncategory: "SANS_SERIF"\n'
    const capture = (...args: unknown[]) => {
      out += args.join(' ') + '\n'
    }
    vi.spyOn(console, 'log').mockImplementation(capture)
    vi.spyOn(console, 'warn').mockImplementation(capture)
    vi.spyOn(console, 'error').mockImplementation(capture)
  })

  afterEach(() => {
    process.exitCode = undefined
    vi.restoreAllMocks()
    fs.rmSync(theme, { recursive: true, force: true })
  })

  it('downloads the woff2 and the OFL licence and adds the family to theme.json', async () => {
    await run('Fam Sans')
    expect(process.exitCode).toBeUndefined()
    expect(fs.readFileSync(path.join(theme, 'assets/fonts/fam-sans.woff2'))).toEqual(FONT_BYTES)
    expect(read('assets/fonts/LICENSE-FamSans.txt')).toBe('ofl licence text')
    const themeJson = read('theme.json')
    expect(themeJson).toContain('\n\t\t\t"fontFamilies": [\n\t\t\t\t{')
    expect(JSON.parse(themeJson).settings.typography.fontFamilies).toEqual([
      {
        fontFace: [
          {
            fontDisplay: 'swap',
            fontFamily: 'Fam Sans',
            fontStyle: 'normal',
            fontWeight: '400 700',
            src: ['file:./assets/fonts/fam-sans.woff2'],
          },
        ],
        fontFamily: '"Fam Sans", sans-serif',
        name: 'Fam Sans',
        slug: 'fam-sans',
      },
    ])
    // Only https hosts, and the shared variable file is fetched once.
    expect(requests.every((u) => u.startsWith('https://'))).toBe(true)
    expect(requests.filter((u) => u === `${G}/latin.woff2`)).toHaveLength(1)
  })

  const stack = () => JSON.parse(read('theme.json')).settings.typography.fontFamilies[0].fontFamily

  it.each([
    ['SERIF', 'serif'],
    ['SANS_SERIF', 'sans-serif'],
    ['MONOSPACE', 'monospace'],
    ['HANDWRITING', 'cursive'],
  ])('takes the fallback from the google/fonts category %s', async (category, generic) => {
    metadata = `name: "Fam"\ncategory: "${category}"\n`
    await run('Fam')
    expect(process.exitCode).toBeUndefined()
    expect(stack()).toBe(`Fam, ${generic}`)
    expect(requests).toContain(
      'https://raw.githubusercontent.com/google/fonts/main/ofl/fam/METADATA.pb'
    )
    expect(out).toContain(`fallback ${generic} (google/fonts category ${category})`)
    expect(out).not.toContain('could not tell')
  })

  it.each([
    ['a category with no generic family', 'category: "DISPLAY"\n'],
    ['no METADATA.pb', null],
  ])('uses sans-serif and says so with %s', async (_, value) => {
    metadata = value
    await run('Fam')
    expect(process.exitCode).toBeUndefined()
    expect(stack()).toBe('Fam, sans-serif')
    expect(out).toContain('could not tell which fallback suits Fam, so it is sans-serif')
  })

  it('keeps --fallback over the category, without reading it', async () => {
    metadata = 'category: "SERIF"\n'
    await run('Fam', { fallback: 'monospace' })
    expect(stack()).toBe('Fam, monospace')
    expect(requests.some((u) => u.endsWith('/METADATA.pb'))).toBe(false)
  })

  it('leaves the stack of a family already in theme.json, without reading the category', async () => {
    await run('Fam', { fallback: 'monospace' })
    requests = []
    metadata = null
    out = ''
    await run('Fam')
    expect(stack()).toBe('Fam, monospace')
    expect(requests.some((u) => u.endsWith('/METADATA.pb'))).toBe(false)
    expect(out).not.toContain('fallback')
  })

  it('is idempotent', async () => {
    await run('Fam Sans')
    const before = read('theme.json')
    out = ''
    await run('Fam Sans')
    expect(process.exitCode).toBeUndefined()
    expect(read('theme.json')).toBe(before)
    expect(out).toContain('nothing changed')
  })

  it('uses the Apache licence when there is no OFL, and warns when there is none', async () => {
    licenceStatus = { apache: 200 }
    await run('Fam')
    expect(read('assets/fonts/LICENSE-Fam.txt')).toBe('apache licence text')

    fs.rmSync(path.join(theme, 'assets'), { recursive: true })
    licenceStatus = {}
    await run('Fam')
    expect(process.exitCode).toBeUndefined()
    expect(fs.existsSync(path.join(theme, 'assets/fonts/LICENSE-Fam.txt'))).toBe(false)
    expect(out).toMatch(/No licence file was found for Fam/)
  })

  it('refuses to replace a different font file without --force, writing nothing', async () => {
    fs.mkdirSync(path.join(theme, 'assets/fonts'), { recursive: true })
    fs.writeFileSync(path.join(theme, 'assets/fonts/fam.woff2'), 'other bytes')
    const before = read('theme.json')
    await run('Fam')
    expect(process.exitCode).toBe(1)
    expect(out).toMatch(/fam\.woff2 already exists with different content/)
    expect(read('theme.json')).toBe(before)
    expect(fs.existsSync(path.join(theme, 'assets/fonts/LICENSE-Fam.txt'))).toBe(false)

    process.exitCode = undefined
    await run('Fam', { force: true })
    expect(process.exitCode).toBeUndefined()
    expect(fs.readFileSync(path.join(theme, 'assets/fonts/fam.woff2'))).toEqual(FONT_BYTES)
  })

  it('writes nothing when a download fails', async () => {
    const failing = (async (input: string | URL | Request, init?: RequestInit) =>
      String(input).startsWith(G)
        ? new Response('gone', { status: 404 })
        : fakeFetch(input, init)) as typeof fetch
    const before = read('theme.json')
    await fontsAddCommand('Fam', {}, { cwd: theme, fetch: failing })
    expect(process.exitCode).toBe(1)
    expect(read('theme.json')).toBe(before)
    expect(fs.existsSync(path.join(theme, 'assets'))).toBe(false)
  })

  it('refuses an unknown fallback and a theme without theme.json', async () => {
    await run('Fam', { fallback: 'Arial' })
    expect(process.exitCode).toBe(1)
    process.exitCode = undefined
    fs.rmSync(path.join(theme, 'theme.json'))
    await run('Fam')
    expect(process.exitCode).toBe(1)
    expect(out).toMatch(/No theme.json/)
    expect(requests).toEqual([])
  })

  it('writes the family to the font family token when the theme has tokens/', async () => {
    fs.mkdirSync(path.join(theme, 'tokens'))
    fs.writeFileSync(
      path.join(theme, 'tokens/typography.json'),
      JSON.stringify(
        {
          fontFamily: {
            $type: 'fontFamily',
            'system-font': { $value: ['system-ui', 'sans-serif'], $description: 'System Font' },
          },
        },
        null,
        2
      ) + '\n'
    )
    await run('Fam')
    expect(process.exitCode).toBeUndefined()
    const tokens = JSON.parse(read('tokens/typography.json'))
    expect(tokens.fontFamily.fam.$extensions['org.wordpress'].fontFace[0].src).toEqual([
      'file:./assets/fonts/fam.woff2',
    ])
    const slugs = JSON.parse(read('theme.json')).settings.typography.fontFamilies.map(
      (f: { slug: string }) => f.slug
    )
    expect(slugs).toContain('fam')
    expect(slugs).toContain('system-font')
  })
})
