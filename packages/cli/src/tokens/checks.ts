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

/** Warn about each declared pair below WCAG AA, and about pairs that cannot be checked. */
export function checkContrast(palette: ColorPreset[], pairs: ContrastPair[]): TokenDiagnostic[] {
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
    const fgColor = parseColor(fg.color)
    const bgColor = parseColor(bg.color)
    if (!fgColor || !bgColor || fgColor.a < 1 || bgColor.a < 1) {
      diagnostics.push({
        level: 'warning',
        code: 'contrast-unchecked',
        message: `contrast pair ${label} was not checked: only opaque hex and rgb() colors can be checked`,
      })
      continue
    }
    const ratio = contrastRatio(fgColor, bgColor)
    const minimum = AA_RATIOS[pair.level]
    if (ratio < minimum) {
      diagnostics.push({
        level: 'warning',
        code: 'contrast',
        message: `contrast ${label} is ${formatRatio(ratio)}, below WCAG AA ${minimum}:1 for ${LEVEL_LABELS[pair.level]}`,
      })
    }
  }
  return diagnostics
}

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
} as const

/**
 * The theme.json setting that keeps WordPress's defaults for each section. While it is on
 * (the default), WordPress drops theme presets whose slug matches a default one.
 */
const DEFAULTS_SETTING = {
  palette: ['color', 'defaultPalette'],
  fontSizes: ['typography', 'defaultFontSizes'],
  spacingSizes: ['spacing', 'defaultSpacingSizes'],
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
