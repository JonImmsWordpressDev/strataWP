import type { ParityProperty } from './types'

const COLOR_PROPERTIES: ParityProperty[] = ['color', 'background-color']

function normalizeColor(value: string): string {
  const match =
    /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(value)
  if (!match) return value
  const [, r, g, b, a] = match
  const alpha = a === undefined ? 1 : a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a)
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function roundPx(value: string): string {
  return value.replace(/(-?\d*\.?\d+)px/g, (_m, n: string) => {
    const rounded = Math.round(parseFloat(n) * 2) / 2
    return `${rounded}px`
  })
}

/** Normalises a computed value so equal-looking values compare equal. */
export function normalizeValue(property: ParityProperty, value: string): string {
  const trimmed = value.trim()
  if (property === 'font-family') {
    return trimmed
      .toLowerCase()
      .replace(/["']/g, '')
      .split(',')
      .map((part) => part.trim())
      .join(',')
  }
  if (COLOR_PROPERTIES.includes(property)) return normalizeColor(trimmed.toLowerCase())
  if (property === 'font-weight') {
    const lower = trimmed.toLowerCase()
    return lower === 'normal' ? '400' : lower === 'bold' ? '700' : lower
  }
  return roundPx(trimmed.toLowerCase())
}
