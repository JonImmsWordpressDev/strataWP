/**
 * Pure template-part generator core.
 * No process.exit, console.*, ora, fs, or process.cwd() calls.
 */
import { generatePartHTML } from '../utils/templates'
import { slugify } from '../utils/validation'
import type { GeneratedFile, GenerateResult } from './types'

export type PartType = 'header' | 'footer' | 'sidebar' | 'content' | 'custom'

/** Template part areas WordPress knows about. */
export type PartArea = 'header' | 'footer' | 'uncategorized'

export interface GeneratePartOptions {
  name: string
  type: PartType
  /**
   * Current contents of the theme's theme.json. When given, the result also
   * carries an updated theme.json that registers the part in `templateParts`.
   */
  themeJson?: string
}

export interface TemplatePartEntry {
  name: string
  title: string
  area: PartArea
}

/** The `templateParts` area for a part type: header, footer, or uncategorized. */
export function partAreaForType(type: PartType): PartArea {
  if (type === 'header' || type === 'footer') {
    return type
  }
  return 'uncategorized'
}

/** "main-header" or "main header" becomes "Main Header". */
function toTitle(name: string): string {
  return name
    .trim()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/** Index just past the JSON string that opens at `start`. */
function skipString(text: string, start: number): number {
  let i = start + 1
  while (i < text.length && text[i] !== '"') {
    i += text[i] === '\\' ? 2 : 1
  }
  return i + 1
}

/** Index just past the JSON value that starts at `start`. */
function skipValue(text: string, start: number): number {
  let depth = 0
  let i = start
  while (i < text.length) {
    const ch = text[i]
    if (ch === '"') {
      i = skipString(text, i)
      if (depth === 0) return i
      continue
    }
    if (ch === '{' || ch === '[') {
      depth++
    } else if (ch === '}' || ch === ']') {
      if (depth === 0) return i
      depth--
      if (depth === 0) return i + 1
    } else if (depth === 0 && (ch === ',' || /\s/.test(ch))) {
      return i
    }
    i++
  }
  return i
}

/** The [start, end) span of a top-level key's value in valid JSON object text. */
function findTopLevelValue(text: string, key: string): [number, number] | null {
  let depth = 0
  let lastKey: string | null = null
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === '"') {
      const end = skipString(text, i)
      if (depth === 1) lastKey = JSON.parse(text.slice(i, end)) as string
      i = end
      continue
    }
    if (ch === ':' && depth === 1 && lastKey === key) {
      let start = i + 1
      while (/\s/.test(text[start])) start++
      return [start, skipValue(text, start)]
    }
    if (ch === '{' || ch === '[') depth++
    else if (ch === '}' || ch === ']') depth--
    i++
  }
  return null
}

/**
 * Add a part to theme.json `templateParts`, or replace the entry with the same
 * name in place. Only the `templateParts` value is rewritten: the rest of the file keeps
 * its exact text, and the new value uses the file's indentation.
 *
 * @throws Error when theme.json is not a JSON object.
 */
export function registerTemplatePart(themeJson: string, entry: TemplatePartEntry): string {
  let data: unknown
  try {
    data = JSON.parse(themeJson)
  } catch (error) {
    throw new Error(`theme.json is not valid JSON: ${(error as Error).message}`)
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('theme.json must contain a JSON object')
  }

  const json = data as Record<string, unknown>
  const templateParts = Array.isArray(json.templateParts) ? [...json.templateParts] : []
  const registered = { area: entry.area, name: entry.name, title: entry.title }
  const index = templateParts.findIndex(
    (part) => part && typeof part === 'object' && (part as { name?: unknown }).name === entry.name
  )
  if (index === -1) {
    templateParts.push(registered)
  } else {
    templateParts[index] = registered
  }

  const indentMatch = themeJson.match(/\n([ \t]+)\S/)
  const indent = indentMatch ? indentMatch[1] : '  '
  // The value sits one level deep, so continuation lines get one extra indent.
  const value = JSON.stringify(templateParts, null, indent).split('\n').join(`\n${indent}`)

  const span = findTopLevelValue(themeJson, 'templateParts')
  if (span) {
    return themeJson.slice(0, span[0]) + value + themeJson.slice(span[1])
  }

  // No templateParts yet: add it as the last top-level key.
  const close = themeJson.lastIndexOf('}')
  let last = close - 1
  while (last >= 0 && /\s/.test(themeJson[last])) last--
  const comma = themeJson[last] === '{' ? '' : ','
  return (
    themeJson.slice(0, last + 1) +
    `${comma}\n${indent}"templateParts": ${value}\n` +
    themeJson.slice(close)
  )
}

export function generatePart(options: GeneratePartOptions): GenerateResult {
  const { name, type, themeJson } = options

  const slug = slugify(name)
  const entry: TemplatePartEntry = { name: slug, title: toTitle(name), area: partAreaForType(type) }

  const files: GeneratedFile[] = [{ path: `parts/${slug}.html`, content: generatePartHTML(type) }]
  const messages = [`Part: parts/${slug}.html`, `Type: ${type}`, `Area: ${entry.area}`]

  if (themeJson === undefined) {
    messages.push(
      `No theme.json found: add ${JSON.stringify(entry)} to its templateParts to register the part`
    )
  } else {
    files.push({ path: 'theme.json', content: registerTemplatePart(themeJson, entry) })
    messages.push('Registered in theme.json templateParts')
  }

  messages.push(`Next: Use in templates with <!-- wp:template-part {"slug":"${slug}"} /-->`)

  return { files, messages }
}
