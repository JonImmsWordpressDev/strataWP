/**
 * Read W3C Design Tokens (DTCG) files into theme.json presets. Pure: no fs or console.
 *
 * Top-level groups map to theme.json sections, whichever file holds them:
 *   color      -> settings.color.palette        ($type color)
 *   fontSize   -> settings.typography.fontSizes ($type dimension)
 *   fontFamily -> settings.typography.fontFamilies ($type fontFamily)
 *   spacing    -> settings.spacing.spacingSizes ($type dimension)
 *   gradient   -> settings.color.gradients     ($type gradient, written as linear-gradient())
 *   shadow     -> settings.shadow.presets      ($type shadow, written as a box-shadow value)
 * A token's key is the preset slug (nested groups join with "-"), its `$description` the
 * name. WordPress-only data sits in `$extensions["org.wordpress"]`: `fluid` and `size` on
 * sizes, `fontFace` on font families, `angle` on gradients, and `contrastPairs` on the color
 * group. A gradient stop or shadow color that aliases a color token is written as that
 * preset's `var(--wp--preset--color--<slug>)`, so a palette change reaches it. Other
 * top-level groups are not presets, but tokens may alias them (`"{base.blue}"`).
 */
import { isOrderedObject, parseOrderedJson, toPlain } from './ordered-json'
import type { OrderedJson, OrderedObject } from './ordered-json'

export const WP_EXTENSION = 'org.wordpress'

export interface TokenFile {
  /** Path shown in messages, such as tokens/color.json. */
  path: string
  text: string
}

export interface TokenDiagnostic {
  level: 'error' | 'warning'
  code: string
  message: string
  file?: string
}

export interface ColorPreset {
  slug: string
  name: string
  color: string
}

export interface FontSizePreset {
  slug: string
  name: string
  size: string
  fluid?: false | Record<string, unknown>
}

export interface FontFamilyPreset {
  slug: string
  name: string
  fontFamily: string
  fontFace?: unknown[]
}

export interface SpacingPreset {
  slug: string
  name: string
  size: string
}

export interface GradientPreset {
  slug: string
  name: string
  gradient: string
}

export interface ShadowPreset {
  slug: string
  name: string
  shadow: string
}

/** One shadow layer as box-shadow parts: dimensions and color as CSS strings. */
export interface ShadowLayer {
  offsetX: string
  offsetY: string
  blur: string
  spread?: string
  color: string
  inset?: boolean
}

/**
 * A box-shadow value from layers: `[inset] <x> <y> <blur> [<spread>] <color>`, comma
 * separated. A layer without `spread` leaves it out (CSS reads it as 0).
 */
export function shadowCss(layers: ShadowLayer[]): string {
  return layers
    .map((layer) =>
      [
        ...(layer.inset ? ['inset'] : []),
        layer.offsetX,
        layer.offsetY,
        layer.blur,
        ...(layer.spread !== undefined ? [layer.spread] : []),
        layer.color,
      ].join(' ')
    )
    .join(', ')
}

/** The angle a gradient token without `org.wordpress.angle` gets (CSS's own default). */
export const DEFAULT_GRADIENT_ANGLE = '180deg'

/** `text` needs 4.5:1; `large` (large text) and `ui` (components, graphics) need 3:1. */
export type ContrastLevel = 'text' | 'large' | 'ui'

export interface ContrastPair {
  foreground: string
  background: string
  level: ContrastLevel
}

export interface TokenSections {
  palette?: ColorPreset[]
  fontSizes?: FontSizePreset[]
  fontFamilies?: FontFamilyPreset[]
  spacingSizes?: SpacingPreset[]
  gradients?: GradientPreset[]
  shadows?: ShadowPreset[]
  contrastPairs: ContrastPair[]
}

export interface ParsedTokens {
  sections: TokenSections
  diagnostics: TokenDiagnostic[]
}

type SectionKey = 'color' | 'fontSize' | 'fontFamily' | 'spacing' | 'gradient' | 'shadow'

const SECTION_TYPES: Record<SectionKey, string> = {
  color: 'color',
  fontSize: 'dimension',
  fontFamily: 'fontFamily',
  spacing: 'dimension',
  gradient: 'gradient',
  shadow: 'shadow',
}

const CONTRAST_LEVELS: ContrastLevel[] = ['text', 'large', 'ui']

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
])

interface Token {
  /** Dotted path, such as color.base. */
  path: string
  slug: string
  node: OrderedObject
  type: string | undefined
  file: string | undefined
}

function isToken(node: OrderedJson | undefined): node is OrderedObject {
  return isOrderedObject(node) && node.has('$value')
}

function stringAt(node: OrderedObject, key: string): string | undefined {
  const value = node.get(key)
  return typeof value === 'string' ? value : undefined
}

function wpExtension(node: OrderedObject): OrderedObject | undefined {
  const extensions = node.get('$extensions')
  if (!isOrderedObject(extensions)) return undefined
  const wp = extensions.get(WP_EXTENSION)
  return isOrderedObject(wp) ? wp : undefined
}

/** Quote a font family name for a CSS font stack when it is not a bare identifier. */
function cssFamilyName(name: string): string {
  const trimmed = name.trim()
  if (GENERIC_FAMILIES.has(trimmed) || /^["']/.test(trimmed)) return trimmed
  if (/^-?[A-Za-z_][A-Za-z0-9_-]*$/.test(trimmed)) return trimmed
  return `'${trimmed.replace(/'/g, "\\'")}'`
}

/** WordPress builds preset variable names from the slug in kebab case. */
export function toKebabCase(slug: string): string {
  return slug
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
}

/** A gradient stop position (0 to 1) as a CSS percentage. */
export function stopPercent(position: number): string {
  return `${Number((position * 100).toFixed(4))}%`
}

function hexByte(channel: number): string {
  const byte = Math.round(Math.min(1, Math.max(0, channel)) * 255)
  return byte.toString(16).padStart(2, '0')
}

class TokenReader {
  readonly diagnostics: TokenDiagnostic[] = []
  private readonly tree: OrderedObject = new Map()
  private readonly sources = new Map<string, string>()

  error(code: string, message: string, file?: string): void {
    this.diagnostics.push({ level: 'error', code, message, file })
  }

  /** Merge one file's groups into the combined tree. */
  add(file: TokenFile): void {
    let root: OrderedJson
    try {
      root = parseOrderedJson(file.text)
    } catch (error) {
      this.error('invalid-json', `not valid JSON: ${(error as Error).message}`, file.path)
      return
    }
    if (!isOrderedObject(root)) {
      this.error('invalid-file', 'a token file must contain a JSON object', file.path)
      return
    }
    for (const [key, node] of root) {
      // Tokens Studio keeps $themes and $metadata at the top level of its own files.
      if (key.startsWith('$')) continue
      this.mergeInto(this.tree, key, node, key, file.path)
    }
  }

  private mergeInto(
    target: OrderedObject,
    key: string,
    node: OrderedJson,
    path: string,
    file: string
  ): void {
    const existing = target.get(key)
    // Group properties ($type, $description, $extensions): a later file's value wins.
    if (key.startsWith('$')) {
      target.set(key, node)
      return
    }
    if (isToken(node) || !isOrderedObject(node)) {
      if (existing !== undefined) {
        this.error(
          'duplicate-token',
          `${path} is defined in both ${this.sources.get(path) ?? 'another file'} and ${file}`,
          file
        )
        return
      }
      target.set(key, node)
      this.sources.set(path, file)
      return
    }
    if (existing === undefined) {
      target.set(key, new Map())
    } else if (!isOrderedObject(existing) || isToken(existing)) {
      this.error('duplicate-token', `${path} is both a token and a group`, file)
      return
    }
    this.sources.set(path, this.sources.get(path) ?? file)
    const group = target.get(key) as OrderedObject
    for (const [childKey, child] of node) {
      this.mergeInto(group, childKey, child, `${path}.${childKey}`, file)
    }
  }

  /** The tokens of one top-level group, nested groups flattened into "-"-joined slugs. */
  private tokens(section: SectionKey): Token[] | undefined {
    const group = this.tree.get(section)
    if (group === undefined) return undefined
    if (!isOrderedObject(group) || isToken(group)) {
      this.error(
        'invalid-group',
        `"${section}" must be a group of tokens`,
        this.sources.get(section)
      )
      return []
    }
    const out: Token[] = []
    const walk = (node: OrderedObject, path: string[], inherited: string | undefined) => {
      const type = stringAt(node, '$type') ?? inherited
      for (const [key, child] of node) {
        if (key.startsWith('$')) continue
        const childPath = [...path, key]
        if (isToken(child)) {
          const dotted = [section, ...childPath].join('.')
          out.push({
            path: dotted,
            slug: childPath.join('-'),
            node: child,
            type: stringAt(child, '$type') ?? type,
            file: this.sources.get(dotted),
          })
        } else if (isOrderedObject(child)) {
          walk(child, childPath, type)
        }
      }
    }
    walk(group, [], undefined)

    const seen = new Set<string>()
    for (const token of out) {
      if (seen.has(token.slug)) {
        this.error(
          'duplicate-slug',
          `${section} has two tokens with the slug "${token.slug}"`,
          token.file
        )
      }
      seen.add(token.slug)
    }
    return out
  }

  /** Follow `{group.token}` references to a final `$value`. */
  private resolve(token: Token): OrderedJson | undefined {
    return this.resolveFrom(token.node.get('$value') as OrderedJson, token)
  }

  /** The token a `{group.token}` reference points at, if any. */
  private lookup(target: string): OrderedObject | undefined {
    let node: OrderedJson | undefined = this.tree
    for (const part of target.split('.')) {
      node = isOrderedObject(node) ? node.get(part) : undefined
    }
    return isToken(node) ? node : undefined
  }

  /** Follow references from `start`, reporting problems against `token`. */
  private resolveFrom(start: OrderedJson, token: Token): OrderedJson | undefined {
    let value = start
    const seen = new Set([token.path])
    for (;;) {
      if (typeof value !== 'string') return value
      const match = /^\{([^{}]+)\}$/.exec(value.trim())
      if (!match) return value
      const target = match[1]
      if (seen.has(target)) {
        this.error(
          'alias-cycle',
          `${token.path} has a circular reference through {${target}}`,
          token.file
        )
        return undefined
      }
      seen.add(target)
      const node = this.lookup(target)
      if (!node) {
        this.error(
          'unresolved-alias',
          `${token.path} refers to {${target}}, which is not a token`,
          token.file
        )
        return undefined
      }
      value = node.get('$value') as OrderedJson
    }
  }

  private checkType(token: Token, expected: string): boolean {
    if (token.type === undefined || token.type === expected) return true
    this.error(
      'type-mismatch',
      `${token.path} has $type "${token.type}", but this group needs "${expected}"`,
      token.file
    )
    return false
  }

  private name(token: Token): string {
    return stringAt(token.node, '$description') ?? token.slug
  }

  private colorValue(token: Token, value: OrderedJson): string | undefined {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
    if (isOrderedObject(value)) {
      const hex = value.get('hex')
      const components = value.get('components')
      const alpha = value.get('alpha')
      const translucent = typeof alpha === 'number' && alpha < 1
      if (typeof hex === 'string') return translucent ? `${hex}${hexByte(alpha)}` : hex
      if (
        value.get('colorSpace') === 'srgb' &&
        Array.isArray(components) &&
        components.length === 3 &&
        components.every((c) => typeof c === 'number')
      ) {
        const rgb = (components as number[]).map(hexByte).join('')
        return `#${rgb}${translucent ? hexByte(alpha) : ''}`
      }
    }
    this.error(
      'invalid-value',
      `${token.path} needs a color string, or an sRGB color object with hex or components`,
      token.file
    )
    return undefined
  }

  /** A dimension: `org.wordpress.size` (any CSS length, such as a clamp()) wins over `$value`. */
  private dimensionValue(token: Token): string | undefined {
    const wp = wpExtension(token.node)
    if (wp?.has('size')) {
      const size = wp.get('size')
      if (typeof size === 'string' && size.trim() !== '') return size.trim()
      this.error(
        'invalid-extension',
        `${token.path}: org.wordpress.size must be a CSS value string`,
        token.file
      )
      return undefined
    }
    const value = this.resolve(token)
    if (value === undefined) return undefined
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
    if (isOrderedObject(value)) {
      const amount = value.get('value')
      const unit = value.get('unit')
      if (typeof amount === 'number' && typeof unit === 'string') return `${amount}${unit}`
    }
    this.error(
      'invalid-value',
      `${token.path} needs a dimension such as "20px" or {"value": 20, "unit": "px"}`,
      token.file
    )
    return undefined
  }

  private fontFamilyValue(token: Token, value: OrderedJson): string | undefined {
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
    if (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'string')) {
      return (value as string[]).map(cssFamilyName).join(', ')
    }
    this.error(
      'invalid-value',
      `${token.path} needs a font family string or a list of family names`,
      token.file
    )
    return undefined
  }

  palette(): ColorPreset[] | undefined {
    const tokens = this.tokens('color')
    if (!tokens) return undefined
    const out: ColorPreset[] = []
    for (const token of tokens) {
      if (!this.checkType(token, SECTION_TYPES.color)) continue
      const value = this.resolve(token)
      const color = value === undefined ? undefined : this.colorValue(token, value)
      if (color !== undefined) out.push({ slug: token.slug, name: this.name(token), color })
    }
    return out
  }

  fontSizes(): FontSizePreset[] | undefined {
    const tokens = this.tokens('fontSize')
    if (!tokens) return undefined
    const out: FontSizePreset[] = []
    for (const token of tokens) {
      if (!this.checkType(token, SECTION_TYPES.fontSize)) continue
      const size = this.dimensionValue(token)
      if (size === undefined) continue
      const preset: FontSizePreset = { slug: token.slug, name: this.name(token), size }
      const fluid = wpExtension(token.node)?.get('fluid')
      if (fluid === false) {
        preset.fluid = false
      } else if (isOrderedObject(fluid)) {
        preset.fluid = toPlain(fluid) as Record<string, unknown>
      } else if (fluid !== undefined) {
        this.error(
          'invalid-extension',
          `${token.path}: org.wordpress.fluid must be false or an object`,
          token.file
        )
        continue
      }
      out.push(preset)
    }
    return out
  }

  fontFamilies(): FontFamilyPreset[] | undefined {
    const tokens = this.tokens('fontFamily')
    if (!tokens) return undefined
    const out: FontFamilyPreset[] = []
    for (const token of tokens) {
      if (!this.checkType(token, SECTION_TYPES.fontFamily)) continue
      const value = this.resolve(token)
      const fontFamily = value === undefined ? undefined : this.fontFamilyValue(token, value)
      if (fontFamily === undefined) continue
      const preset: FontFamilyPreset = { slug: token.slug, name: this.name(token), fontFamily }
      const fontFace = wpExtension(token.node)?.get('fontFace')
      if (Array.isArray(fontFace)) {
        preset.fontFace = toPlain(fontFace) as unknown[]
      } else if (fontFace !== undefined) {
        this.error(
          'invalid-extension',
          `${token.path}: org.wordpress.fontFace must be a list`,
          token.file
        )
        continue
      }
      out.push(preset)
    }
    return out
  }

  spacingSizes(): SpacingPreset[] | undefined {
    const tokens = this.tokens('spacing')
    if (!tokens) return undefined
    const out: SpacingPreset[] = []
    for (const token of tokens) {
      if (!this.checkType(token, SECTION_TYPES.spacing)) continue
      const size = this.dimensionValue(token)
      if (size !== undefined) out.push({ slug: token.slug, name: this.name(token), size })
    }
    return out
  }

  /** A gradient stop's or shadow's color: a palette preset variable when it aliases a color token. */
  private stopColor(token: Token, color: OrderedJson): string | undefined {
    const target = typeof color === 'string' ? /^\{([^{}]+)\}$/.exec(color.trim())?.[1] : undefined
    if (target?.startsWith('color.') && this.lookup(target)) {
      return `var(--wp--preset--color--${toKebabCase(target.slice('color.'.length).split('.').join('-'))})`
    }
    const value = this.resolveFrom(color, token)
    return value === undefined ? undefined : this.colorValue(token, value)
  }

  /** A DTCG gradient (a list of color stops) as a linear-gradient() at `org.wordpress.angle`. */
  private gradientValue(token: Token): string | undefined {
    const wp = wpExtension(token.node)
    const angle = wp?.has('angle') ? wp.get('angle') : DEFAULT_GRADIENT_ANGLE
    if (typeof angle !== 'string' || angle.trim() === '') {
      this.error(
        'invalid-extension',
        `${token.path}: org.wordpress.angle must be a CSS angle string such as "90deg"`,
        token.file
      )
      return undefined
    }
    const value = this.resolve(token)
    if (value === undefined) return undefined
    const invalid = () => {
      this.error(
        'invalid-value',
        `${token.path} needs a list of at least two stops such as {"color": "{color.primary}", "position": 0}`,
        token.file
      )
      return undefined
    }
    if (!Array.isArray(value) || value.length < 2) return invalid()
    const stops: string[] = []
    for (const stop of value) {
      if (!isOrderedObject(stop) || !stop.has('color') || !stop.has('position')) return invalid()
      const color = this.stopColor(token, stop.get('color') as OrderedJson)
      if (color === undefined) return undefined
      const position = this.resolveFrom(stop.get('position') as OrderedJson, token)
      if (typeof position !== 'number' || position < 0 || position > 1) {
        this.error(
          'invalid-value',
          `${token.path}: a gradient stop position must be a number from 0 to 1`,
          token.file
        )
        return undefined
      }
      stops.push(`${color} ${stopPercent(position)}`)
    }
    return `linear-gradient(${angle.trim()}, ${stops.join(', ')})`
  }

  gradients(): GradientPreset[] | undefined {
    const tokens = this.tokens('gradient')
    if (!tokens) return undefined
    const out: GradientPreset[] = []
    for (const token of tokens) {
      if (!this.checkType(token, SECTION_TYPES.gradient)) continue
      const gradient = this.gradientValue(token)
      if (gradient !== undefined) out.push({ slug: token.slug, name: this.name(token), gradient })
    }
    return out
  }

  /** A shadow dimension: a CSS string ("4px", "0") or a DTCG dimension object. */
  private shadowDimension(token: Token, value: OrderedJson | undefined): string | undefined {
    const resolved = value === undefined ? undefined : this.resolveFrom(value, token)
    if (typeof resolved === 'string' && resolved.trim() !== '') return resolved.trim()
    if (typeof resolved === 'number' && resolved === 0) return '0'
    if (isOrderedObject(resolved)) {
      const amount = resolved.get('value')
      const unit = resolved.get('unit')
      if (typeof amount === 'number' && typeof unit === 'string') return `${amount}${unit}`
    }
    return undefined
  }

  /** A DTCG shadow (one layer object, or a list of them) as a box-shadow value. */
  private shadowValue(token: Token): string | undefined {
    const value = this.resolve(token)
    if (value === undefined) return undefined
    const invalid = (detail: string) => {
      this.error('invalid-value', `${token.path}: ${detail}`, token.file)
      return undefined
    }
    const list = Array.isArray(value) ? value : [value]
    if (list.length === 0) return invalid('needs at least one shadow layer')
    const layers: ShadowLayer[] = []
    for (const item of list) {
      const layer = isOrderedObject(item) ? item : undefined
      if (
        !layer ||
        !layer.has('color') ||
        !layer.has('offsetX') ||
        !layer.has('offsetY') ||
        !layer.has('blur')
      ) {
        return invalid(
          'a shadow layer needs color, offsetX, offsetY and blur, such as {"color": "{color.contrast}", "offsetX": "0px", "offsetY": "4px", "blur": "12px", "spread": "0px"}'
        )
      }
      const color = this.stopColor(token, layer.get('color') as OrderedJson)
      if (color === undefined) return undefined
      const parts: Record<string, string | undefined> = {}
      for (const key of ['offsetX', 'offsetY', 'blur', 'spread']) {
        if (!layer.has(key)) continue
        parts[key] = this.shadowDimension(token, layer.get(key) as OrderedJson)
        if (parts[key] === undefined) {
          return invalid(
            `shadow ${key} needs a dimension such as "4px" or {"value": 4, "unit": "px"}`
          )
        }
      }
      const inset = layer.get('inset')
      if (inset !== undefined && typeof inset !== 'boolean')
        return invalid('shadow inset must be true or false')
      layers.push({
        offsetX: parts.offsetX as string,
        offsetY: parts.offsetY as string,
        blur: parts.blur as string,
        ...(parts.spread !== undefined ? { spread: parts.spread } : {}),
        color,
        ...(inset ? { inset: true } : {}),
      })
    }
    return shadowCss(layers)
  }

  shadows(): ShadowPreset[] | undefined {
    const tokens = this.tokens('shadow')
    if (!tokens) return undefined
    const out: ShadowPreset[] = []
    for (const token of tokens) {
      if (!this.checkType(token, SECTION_TYPES.shadow)) continue
      const shadow = this.shadowValue(token)
      if (shadow !== undefined) out.push({ slug: token.slug, name: this.name(token), shadow })
    }
    return out
  }

  contrastPairs(): ContrastPair[] {
    const group = this.tree.get('color')
    if (!isOrderedObject(group)) return []
    const raw = wpExtension(group)?.get('contrastPairs')
    if (raw === undefined) return []
    const file = this.sources.get('color')
    if (!Array.isArray(raw)) {
      this.error(
        'invalid-extension',
        'color: org.wordpress.contrastPairs must be a list of pairs',
        file
      )
      return []
    }
    const out: ContrastPair[] = []
    for (const pair of raw) {
      const [foreground, background, level = 'text'] = Array.isArray(pair) ? pair : []
      if (
        !Array.isArray(pair) ||
        pair.length > 3 ||
        typeof foreground !== 'string' ||
        typeof background !== 'string' ||
        !CONTRAST_LEVELS.includes(level as ContrastLevel)
      ) {
        this.error(
          'invalid-extension',
          `color: a contrast pair must be ["foreground", "background"] with an optional "text", "large" or "ui", not ${JSON.stringify(toPlain(pair))}`,
          file
        )
        continue
      }
      out.push({ foreground, background, level: level as ContrastLevel })
    }
    return out
  }
}

/**
 * Read DTCG token files into the theme.json presets they define. A section is present only
 * when its group exists in some file, so callers leave the other sections alone. Files
 * are read in path order, so messages and duplicate reports are the same on every run.
 */
export function parseTokenFiles(files: TokenFile[]): ParsedTokens {
  const reader = new TokenReader()
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) reader.add(file)

  const sections: TokenSections = { contrastPairs: reader.contrastPairs() }
  const palette = reader.palette()
  const fontSizes = reader.fontSizes()
  const fontFamilies = reader.fontFamilies()
  const spacingSizes = reader.spacingSizes()
  const gradients = reader.gradients()
  const shadows = reader.shadows()
  if (palette) sections.palette = palette
  if (fontSizes) sections.fontSizes = fontSizes
  if (fontFamilies) sections.fontFamilies = fontFamilies
  if (spacingSizes) sections.spacingSizes = spacingSizes
  if (gradients) sections.gradients = gradients
  if (shadows) sections.shadows = shadows
  return { sections, diagnostics: reader.diagnostics }
}
