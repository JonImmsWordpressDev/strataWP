/**
 * Google Fonts for `stratawp fonts:add`: the css2 request, its `@font-face` rules, the files
 * they become (named the way core's self-hosted Fonts mode looks them up), the licence
 * and category locations and the theme.json font family. Pure: no fs, network, console or process calls.
 */

import { parseThemeJson, setValueAtPath } from '../utils/theme-json-edit'

export const FONT_DIR = 'assets/fonts'
export const CSS2_ENDPOINT = 'https://fonts.googleapis.com/css2'
export const LICENCE_ROOT = 'https://raw.githubusercontent.com/google/fonts/main'

export type FontStyle = 'normal' | 'italic'

export interface FontRequest {
  family: string
  weights: number[]
  styles: FontStyle[]
  subsets: string[]
}

/** One `@font-face` rule of a css2 response, with the subset comment above it. */
export interface GoogleFace {
  subset: string
  style: FontStyle
  /** `400`, or `100 900` for a variable face. */
  weight: string
  url: string
  unicodeRange?: string
}

/** A theme.json `fontFace` entry. */
export interface FontFaceEntry {
  fontDisplay: string
  fontFamily: string
  fontStyle: FontStyle
  fontWeight: string
  src: string[]
  unicodeRange?: string
}

export interface PlannedFile {
  /** File name inside assets/fonts. */
  file: string
  url: string
  face: FontFaceEntry
}

const FAMILY_PATTERN = /^[A-Za-z0-9]+(?: [A-Za-z0-9]+)*$/
const SUBSET_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const GENERIC_FALLBACKS = [
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
] as const

/** The preset slug core uses for a family (`Playfair Display` to `playfair-display`). */
export function familySlug(family: string): string {
  return family.trim().toLowerCase().replace(/\s+/g, '-')
}

/** Check and normalise the command's options. */
export function parseFontRequest(
  family: string,
  options: { weights?: string; styles?: string; subsets?: string } = {}
): FontRequest {
  const name = family.trim().replace(/\s+/g, ' ')
  if (!FAMILY_PATTERN.test(name)) {
    throw new Error(
      `"${family}" is not a Google Fonts family name (letters, digits and single spaces only).`
    )
  }
  const list = (value: string | undefined, fallback: string) => [
    ...new Set(
      (value ?? fallback)
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    ),
  ]

  const weights = list(options.weights, '400,700').map((w) => {
    const n = Number(w)
    if (!/^\d+$/.test(w) || n < 1 || n > 1000) {
      throw new Error(`Weight "${w}" is not a number from 1 to 1000.`)
    }
    return n
  })
  const styles = list(options.styles, 'normal').map((s) => {
    if (s !== 'normal' && s !== 'italic') {
      throw new Error(`Style "${s}" is not normal or italic.`)
    }
    return s as FontStyle
  })
  const subsets = list(options.subsets, 'latin').map((s) => {
    if (!SUBSET_PATTERN.test(s)) throw new Error(`Subset "${s}" is not a subset name.`)
    return s
  })
  if (weights.length === 0) throw new Error('Give at least one weight.')
  if (styles.length === 0) throw new Error('Give at least one style.')
  if (subsets.length === 0) throw new Error('Give at least one subset.')
  return {
    family: name,
    weights: weights.sort((a, b) => a - b),
    styles: (['normal', 'italic'] as const).filter((s) => styles.includes(s)),
    subsets,
  }
}

/** The css2 URL for every requested weight and style, as `ital,wght` tuples. */
export function css2Url(request: FontRequest): string {
  const tuples = request.styles.flatMap((style) =>
    request.weights.map((w) => `${style === 'italic' ? 1 : 0},${w}`)
  )
  const family = `${request.family.replace(/ /g, '+')}:ital,wght@${tuples.join(';')}`
  return `${CSS2_ENDPOINT}?family=${family}&display=swap`
}

const declaration = (block: string, name: string): string | undefined =>
  new RegExp(`(?:^|[;{\\s])${name}\\s*:\\s*([^;]+);`).exec(block)?.[1].trim()

/**
 * The `@font-face` rules of a css2 response. Google puts a `/* subset *\/` comment above each
 * rule; a rule with no comment gets the subset `unknown`.
 *
 * @throws Error when a rule has no `url()` or a style other than normal and italic.
 */
export function parseGoogleCss(css: string): GoogleFace[] {
  const faces: GoogleFace[] = []
  const rule = /(?:\/\*\s*([^*]*?)\s*\*\/\s*)?@font-face\s*\{([^}]*)\}/g
  for (let match = rule.exec(css); match; match = rule.exec(css)) {
    const [, subset, block] = match
    const url = /url\(\s*['"]?([^'")\s]+)['"]?\s*\)/.exec(declaration(block, 'src') ?? '')?.[1]
    if (!url) throw new Error('A @font-face rule in the Google Fonts response has no url().')
    const style = declaration(block, 'font-style') ?? 'normal'
    if (style !== 'normal' && style !== 'italic') {
      throw new Error(`A @font-face rule has the font-style "${style}".`)
    }
    const unicodeRange = declaration(block, 'unicode-range')
    faces.push({
      subset: subset || 'unknown',
      style,
      weight: (declaration(block, 'font-weight') ?? '400').replace(/\s+/g, ' '),
      url,
      ...(unicodeRange ? { unicodeRange } : {}),
    })
  }
  return faces
}

const weightRange = (weights: string[]): string => {
  const numbers = weights.flatMap((w) => w.split(' ').map(Number))
  const min = Math.min(...numbers)
  const max = Math.max(...numbers)
  return min === max ? String(min) : `${min} ${max}`
}

/**
 * The files to download and their `fontFace` entries. Faces that share a URL are one file:
 * a variable font is `<slug>.woff2` (`<slug>-italic.woff2`) with a weight range, a static
 * weight is `<slug>-<weight>.woff2` (`<slug>-<weight>-italic.woff2`), which is what core's
 * self-hosted mode looks for. With more than one subset, the subset follows the slug
 * (`<slug>-latin-ext.woff2`) and every face carries its `unicodeRange`.
 *
 * @throws Error when a requested subset is missing, a file is not woff2, or two files would
 *   get the same name.
 */
export function planFontFiles(request: FontRequest, faces: GoogleFace[]): PlannedFile[] {
  const slug = familySlug(request.family)
  const multi = request.subsets.length > 1
  const wanted = faces.filter((f) => request.subsets.includes(f.subset))
  for (const subset of request.subsets) {
    if (!wanted.some((f) => f.subset === subset)) {
      const offered = [...new Set(faces.map((f) => f.subset))].join(', ') || 'none'
      throw new Error(
        `Google Fonts has no "${subset}" subset for ${request.family} (it offers: ${offered}).`
      )
    }
  }

  const planned: PlannedFile[] = []
  for (const subset of request.subsets) {
    for (const style of request.styles) {
      const group = wanted.filter((f) => f.subset === subset && f.style === style)
      const byUrl = new Map<string, GoogleFace[]>()
      for (const face of group) byUrl.set(face.url, [...(byUrl.get(face.url) ?? []), face])
      for (const [url, shared] of byUrl) {
        if (!/\.woff2(?:$|[?#])/.test(url)) {
          throw new Error(`Google Fonts sent "${url}", which is not a woff2 file.`)
        }
        const weight = weightRange(shared.map((f) => f.weight))
        const variable = shared.length > 1 || weight.includes(' ')
        const base = multi ? `${slug}-${subset}` : slug
        const italic = style === 'italic' ? '-italic' : ''
        const file = variable ? `${base}${italic}.woff2` : `${base}-${weight}${italic}.woff2`
        const range = shared[0].unicodeRange
        planned.push({
          file,
          url,
          face: {
            fontDisplay: 'swap',
            fontFamily: request.family,
            fontStyle: style,
            fontWeight: weight,
            src: [`file:./${FONT_DIR}/${file}`],
            ...(multi && range ? { unicodeRange: range } : {}),
          },
        })
      }
    }
  }

  const seen = new Set<string>()
  for (const { file } of planned) {
    if (seen.has(file)) throw new Error(`Two font files would both be named ${file}.`)
    seen.add(file)
  }
  return planned
}

/** Where the family's licence may be in the google/fonts repository, most common first. */
export function licenceCandidates(family: string): string[] {
  const dir = family.toLowerCase().replace(/[^a-z0-9]/g, '')
  return [
    `${LICENCE_ROOT}/ofl/${dir}/OFL.txt`,
    `${LICENCE_ROOT}/apache/${dir}/LICENSE.txt`,
    `${LICENCE_ROOT}/ufl/${dir}/UFL.txt`,
  ]
}

/** The family's METADATA.pb, in the same google/fonts folder as its licence. */
export function metadataUrl(licenceUrl: string): string {
  return licenceUrl.replace(/[^/]+$/, 'METADATA.pb')
}

/** DISPLAY has no entry: a display face may be serif or not. */
const CATEGORY_FALLBACKS: Record<string, string> = {
  SERIF: 'serif',
  SANS_SERIF: 'sans-serif',
  MONOSPACE: 'monospace',
  HANDWRITING: 'cursive',
}

/** The category a METADATA.pb gives, and the generic family that goes with it, if one does. */
export function metadataCategory(metadata: string): { category?: string; fallback?: string } {
  const category = /^category:\s*"([A-Z_]+)"/m.exec(metadata)?.[1]
  return { category, fallback: category ? CATEGORY_FALLBACKS[category] : undefined }
}

/** `LICENSE-PlayfairDisplay.txt`, next to the font files, like the basic example's. */
export function licenceFileName(family: string): string {
  return `LICENSE-${family.replace(/[^A-Za-z0-9]/g, '')}.txt`
}

/** The preset's `fontFamily` value, quoted when the name has a space. */
export function familyStack(family: string, fallback: string): string {
  const name = family.includes(' ') ? `"${family}"` : family
  return `${name}, ${fallback}`
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** Whether theme.json already lists a family with this slug; its stack is then kept. */
export function hasFontFamily(themeJson: string, slug: string): boolean {
  const { settings } = parseThemeJson(themeJson)
  const typography = isRecord(settings) ? settings.typography : undefined
  const families = isRecord(typography) ? typography.fontFamilies : undefined
  return Array.isArray(families) && families.some((f) => isRecord(f) && f.slug === slug)
}

/**
 * theme.json with the family in `settings.typography.fontFamilies`. A family with the same
 * slug keeps its name, stack and other faces; a face with the same `src` is replaced where it
 * is, and new faces are added after the rest. Running it twice changes nothing.
 *
 * @throws Error when theme.json is not an object or `fontFamilies` is not a list.
 */
export function addFontFamily(
  themeJson: string,
  family: { name: string; slug: string; fontFamily: string; fontFace: FontFaceEntry[] }
): string {
  const root = parseThemeJson(themeJson)
  const settings = isRecord(root.settings) ? root.settings : {}
  const typography = isRecord(settings.typography) ? settings.typography : {}
  const current = typography.fontFamilies ?? []
  if (!Array.isArray(current)) {
    throw new Error('settings.typography.fontFamilies in theme.json is not a list.')
  }

  const families = current.map((entry) => entry as unknown)
  const index = families.findIndex((f) => isRecord(f) && f.slug === family.slug)
  if (index === -1) {
    families.push({
      fontFace: family.fontFace,
      fontFamily: family.fontFamily,
      name: family.name,
      slug: family.slug,
    })
  } else {
    const existing = families[index] as Record<string, unknown>
    const faces: unknown[] = Array.isArray(existing.fontFace) ? [...existing.fontFace] : []
    const srcOf = (face: unknown) =>
      isRecord(face) && Array.isArray(face.src) ? JSON.stringify(face.src) : null
    for (const face of family.fontFace) {
      const at = faces.findIndex((f) => srcOf(f) === JSON.stringify(face.src))
      if (at === -1) faces.push(face)
      else faces[at] = face
    }
    families[index] = { ...existing, fontFace: faces }
  }

  if (JSON.stringify(families) === JSON.stringify(current)) return themeJson
  return setValueAtPath(themeJson, ['settings', 'typography', 'fontFamilies'], families)
}
