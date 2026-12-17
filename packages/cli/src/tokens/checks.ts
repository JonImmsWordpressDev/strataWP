/**
 * Checks on generated presets: WCAG 2.x contrast of the declared color pairs, and preset
 * slugs WordPress would drop because they match a core default. Pure.
 */
import type {
  ColorPreset,
  ContrastLevel,
  ContrastPair,
  TokenDiagnostic,
  TokenSections,
} from './dtcg'

/** WCAG 2.x AA minimum contrast ratios. */
export const AA_RATIOS: Record<ContrastLevel, number> = { text: 4.5, large: 3, ui: 3 }

const LEVEL_LABELS: Record<ContrastLevel, string> = {
  text: 'text',
  large: 'large text',
  ui: 'UI components',
}

export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

/**
 * Parse a hex (#rgb, #rgba, #rrggbb, #rrggbbaa) or rgb()/rgba() color into 0-255 channels
 * and 0-1 alpha. Anything else (named colors, hsl(), var()) returns null.
 */
export function parseColor(value: string): Rgba | null {
  const text = value.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(text)
  if (hex) {
    let digits = hex[1]
    if (digits.length <= 4) digits = [...digits].map((d) => d + d).join('')
    const byte = (i: number) => parseInt(digits.slice(i, i + 2), 16)
    return { r: byte(0), g: byte(2), b: byte(4), a: digits.length === 8 ? byte(6) / 255 : 1 }
  }
  const rgb = /^rgba?\(\s*([^)]*)\)$/.exec(text)
  if (!rgb) return null
  const parts = rgb[1].split(/\s*[,/]\s*|\s+/).filter(Boolean)
  if (parts.length < 3 || parts.length > 4) return null
  const channel = (part: string) =>
    part.endsWith('%') ? (parseFloat(part) / 100) * 255 : parseFloat(part)
  const [r, g, b] = parts.slice(0, 3).map(channel)
  const alpha = parts[3]
  const a =
    alpha === undefined ? 1 : alpha.endsWith('%') ? parseFloat(alpha) / 100 : parseFloat(alpha)
  if ([r, g, b, a].some((n) => Number.isNaN(n))) return null
  return { r, g, b, a }
}

/** WCAG 2.x relative luminance of an sRGB color. */
export function relativeLuminance({ r, g, b }: Rgba): number {
  const linear = (channel: number) => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/** WCAG 2.x contrast ratio, from 1 to 21. */
export function contrastRatio(a: Rgba, b: Rgba): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** Round down, so a ratio just under the minimum never prints as the minimum. */
function formatRatio(ratio: number): string {
  return `${(Math.floor(ratio * 100) / 100).toFixed(2)}:1`
}

/** Source-over compositing of a translucent color on an opaque one. */
export function compositeOver(top: Rgba, bottom: Rgba): Rgba {
  const mix = (t: number, b: number) => t * top.a + b * (1 - top.a)
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 }
}

export interface ContrastOptions {
  /**
   * The page background (theme.json `styles.color.background`, already resolved to a color
   * value). A translucent background is composited over it; without it, such a pair is
   * reported as unchecked.
   */
  pageBackground?: string
}

/**
 * Check one foreground on one background. Translucent colors are composited first: the
 * background over the page background, then the foreground over the result.
 */
function checkColors(
  label: string,
  foreground: string,
  background: string,
  level: ContrastLevel,
  options: ContrastOptions
): TokenDiagnostic | null {
  const unchecked = (why: string): TokenDiagnostic => ({
    level: 'warning',
    code: 'contrast-unchecked',
    message: `contrast ${label} was not checked: ${why}`,
  })
  let fg = parseColor(foreground)
  let bg = parseColor(background)
  if (!fg || !bg) return unchecked('only hex and rgb() colors can be checked')
  if (bg.a < 1) {
    const page = options.pageBackground ? parseColor(options.pageBackground) : null
    if (!page || page.a < 1) {
      return unchecked('the background is translucent and there is no opaque page background')
    }
    bg = compositeOver(bg, page)
  }
  if (fg.a < 1) fg = compositeOver(fg, bg)
  const ratio = contrastRatio(fg, bg)
  const minimum = AA_RATIOS[level]
  if (ratio >= minimum) return null
  return {
    level: 'warning',
    code: 'contrast',
    message: `contrast ${label} is ${formatRatio(ratio)}, below WCAG AA ${minimum}:1 for ${LEVEL_LABELS[level]}`,
  }
}

/** Warn about each declared pair below WCAG AA, and about pairs that cannot be checked. */
export function checkContrast(
  palette: ColorPreset[],
  pairs: ContrastPair[],
  options: ContrastOptions = {}
): TokenDiagnostic[] {
  const diagnostics: TokenDiagnostic[] = []
  const bySlug = new Map(palette.map((preset) => [preset.slug, preset]))
  for (const pair of pairs) {
    const label = `"${pair.foreground}" on "${pair.background}"`
    const fg = bySlug.get(pair.foreground)
    const bg = bySlug.get(pair.background)
    if (!fg || !bg) {
      const missing = !fg ? pair.foreground : pair.background
      diagnostics.push({
        level: 'warning',
        code: 'contrast-unknown-color',
        message: `contrast pair ${label}: there is no color token "${missing}"`,
      })
      continue
    }
    const diagnostic = checkColors(label, fg.color, bg.color, pair.level, options)
    if (diagnostic) diagnostics.push(diagnostic)
  }
  return diagnostics
}

/** A foreground and background that theme.json `styles` sets, as written there. */
export interface DerivedPair {
  /** Where the pair comes from, such as `styles.elements.link`. */
  source: string
  foreground: string
  background: string
  level: ContrastLevel
}

const HEADING_ELEMENTS = new Set(['heading', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

function colorOf(node: unknown): { text?: string; background?: string } {
  const color =
    node && typeof node === 'object' ? (node as Record<string, unknown>).color : undefined
  if (!color || typeof color !== 'object') return {}
  const { text, background } = color as Record<string, unknown>
  return {
    text: typeof text === 'string' ? text : undefined,
    background: typeof background === 'string' ? background : undefined,
  }
}

/**
 * The pairs theme.json `styles` implies: the root text on the root background, and each
 * element's text (links, buttons, headings, captions...) on its own background or, when it
 * sets none, on the root background. Headings are checked as large text. Pseudo-states and
 * block styles are not read.
 */
export function deriveContrastPairs(styles: unknown): DerivedPair[] {
  const root = colorOf(styles)
  const pairs: DerivedPair[] = []
  if (root.text && root.background) {
    pairs.push({
      source: 'styles.color',
      foreground: root.text,
      background: root.background,
      level: 'text',
    })
  }
  const elements =
    styles && typeof styles === 'object' ? (styles as Record<string, unknown>).elements : undefined
  if (elements && typeof elements === 'object') {
    for (const [name, element] of Object.entries(elements as Record<string, unknown>)) {
      const { text, background } = colorOf(element)
      const bg = background ?? root.background
      if (!text || !bg) continue
      pairs.push({
        source: `styles.elements.${name}`,
        foreground: text,
        background: bg,
        level: HEADING_ELEMENTS.has(name) ? 'large' : 'text',
      })
    }
  }
  return pairs
}

const PRESET_VAR = /^var\(\s*--wp--preset--color--([a-z0-9-]+)\s*\)$/i
const PRESET_REF = /^var:preset\|color\|([a-z0-9-]+)$/i

/**
 * Resolve a theme.json style color to a palette slug and a color value. Preset references
 * (`var(--wp--preset--color--x)` or `var:preset|color|x`) resolve through the palette by
 * WordPress's kebab-case slug; anything else is returned as it is.
 */
export function resolveStyleColor(
  value: string,
  palette: ColorPreset[]
): { slug?: string; color: string } | null {
  const text = value.trim()
  const match = PRESET_VAR.exec(text) ?? PRESET_REF.exec(text)
  if (!match) return { color: text }
  const kebab = match[1].toLowerCase()
  const preset = palette.find((p) => toKebab(p.slug) === kebab)
  return preset ? { slug: preset.slug, color: preset.color } : null
}

function toKebab(slug: string): string {
  return slug
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
}

/**
 * Check the pairs theme.json `styles` implies. A pair that resolves to the same slugs and
 * level as a declared pair is skipped, so one problem is reported once.
 */
export function checkDerivedContrast(
  palette: ColorPreset[],
  styles: unknown,
  declared: ContrastPair[] = []
): TokenDiagnostic[] {
  const diagnostics: TokenDiagnostic[] = []
  const seen = new Set(declared.map((p) => `${p.foreground}|${p.background}|${p.level}`))
  const rootBackground = colorOf(styles).background
  const page = rootBackground ? resolveStyleColor(rootBackground, palette) : null
  const options: ContrastOptions = { pageBackground: page?.color }
  for (const pair of deriveContrastPairs(styles)) {
    const fg = resolveStyleColor(pair.foreground, palette)
    const bg = resolveStyleColor(pair.background, palette)
    const name = (value: string, resolved: { slug?: string } | null) =>
      `"${resolved?.slug ?? value}"`
    const label = `${pair.source} ${name(pair.foreground, fg)} on ${name(pair.background, bg)}`
    if (!fg || !bg) {
      diagnostics.push({
        level: 'warning',
        code: 'contrast-unchecked',
        message: `contrast ${label} was not checked: it refers to a color that is not in the palette`,
      })
      continue
    }
    const key = `${fg.slug}|${bg.slug}|${pair.level}`
    if (fg.slug && bg.slug && seen.has(key)) continue
    seen.add(key)
    const diagnostic = checkColors(label, fg.color, bg.color, pair.level, options)
    if (diagnostic) diagnostics.push(diagnostic)
  }
  return diagnostics
}

export type ContrastMode = 'error' | 'warn'

/** True when `CI` is set to anything but an empty string, `0` or `false`. */
function isCI(env: NodeJS.ProcessEnv): boolean {
  const ci = env.CI
  return ci !== undefined && ci !== '' && ci !== '0' && ci.toLowerCase() !== 'false'
}

/**
 * Whether contrast failures fail the run. `STRATAWP_CONTRAST=warn` (or `error`) decides when
 * set; otherwise failures are errors in CI and wherever `enforce` is true (`stratawp bundle`),
 * and warnings elsewhere.
 */
export function contrastMode(
  env: NodeJS.ProcessEnv = process.env,
  options: { enforce?: boolean } = {}
): ContrastMode {
  const setting = env.STRATAWP_CONTRAST?.trim().toLowerCase()
  if (setting === 'warn' || setting === 'error') return setting
  return options.enforce || isCI(env) ? 'error' : 'warn'
}

/** The contrast failures among a run's diagnostics (not the unchecked pairs). */
export function contrastFailures(diagnostics: TokenDiagnostic[]): TokenDiagnostic[] {
  return diagnostics.filter((d) => d.code === 'contrast')
}

/** How to turn the gate off, printed with every gated failure. */
export const CONTRAST_OPT_OUT =
  'Contrast below WCAG AA fails CI builds and stratawp bundle. Fix the colors, or set STRATAWP_CONTRAST=warn to report them as warnings.'

/** Slugs of WordPress core's default presets (wp-includes/theme.json). */
export const CORE_DEFAULT_SLUGS = {
  palette: [
    'black',
    'cyan-bluish-gray',
    'white',
    'pale-pink',
    'vivid-red',
    'luminous-vivid-orange',
    'luminous-vivid-amber',
    'light-green-cyan',
    'vivid-green-cyan',
    'pale-cyan-blue',
    'vivid-cyan-blue',
    'vivid-purple',
  ],
  fontSizes: ['small', 'medium', 'large', 'x-large', 'xx-large'],
  spacingSizes: ['20', '30', '40', '50', '60', '70', '80'],
  gradients: [
    'vivid-cyan-blue-to-vivid-purple',
    'light-green-cyan-to-vivid-green-cyan',
    'luminous-vivid-amber-to-luminous-vivid-orange',
    'luminous-vivid-orange-to-vivid-red',
    'very-light-gray-to-cyan-bluish-gray',
    'cool-to-warm-spectrum',
    'blush-light-purple',
    'blush-bordeaux',
    'luminous-dusk',
    'pale-ocean',
    'electric-grass',
    'midnight',
  ],
  shadows: ['natural', 'deep', 'sharp', 'outlined', 'crisp'],
} as const

/**
 * The theme.json setting that keeps WordPress's defaults for each section. While it is on
 * (the default), WordPress drops theme presets whose slug matches a default one.
 */
const DEFAULTS_SETTING = {
  palette: ['color', 'defaultPalette'],
  fontSizes: ['typography', 'defaultFontSizes'],
  spacingSizes: ['spacing', 'defaultSpacingSizes'],
  gradients: ['color', 'defaultGradients'],
  shadows: ['shadow', 'defaultPresets'],
} as const

function settingAt(settings: unknown, path: readonly string[]): unknown {
  let node = settings
  for (const key of path) {
    node = node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined
  }
  return node
}

/**
 * Warn about preset slugs that match a WordPress core default while that section's
 * defaults are on: WordPress drops the theme's preset, so the token never takes effect.
 */
export function checkCoreSlugs(sections: TokenSections, settings: unknown): TokenDiagnostic[] {
  const diagnostics: TokenDiagnostic[] = []
  for (const key of Object.keys(CORE_DEFAULT_SLUGS) as Array<keyof typeof CORE_DEFAULT_SLUGS>) {
    const presets = sections[key]
    const settingPath = DEFAULTS_SETTING[key]
    if (!presets || settingAt(settings, settingPath) === false) continue
    const core = new Set<string>(CORE_DEFAULT_SLUGS[key])
    for (const preset of presets) {
      if (!core.has(preset.slug)) continue
      diagnostics.push({
        level: 'warning',
        code: 'core-slug',
        message: `${key} slug "${preset.slug}" is a WordPress default: while settings.${settingPath.join('.')} is on, WordPress drops the theme's "${preset.slug}". Rename the token, or set ${settingPath[1]} to false in theme.json`,
      })
    }
  }
  return diagnostics
}
