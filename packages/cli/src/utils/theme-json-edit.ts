/**
 * Minimal-diff edits of a theme.json text. Pure: no fs, console or process calls.
 */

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
 * Parse theme.json text into its root object.
 *
 * @throws Error when the text is not valid JSON or its root is not an object.
 */
export function parseThemeJson(text: string): Record<string, unknown> {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    throw new Error(`theme.json is not valid JSON: ${(error as Error).message}`)
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('theme.json must contain a JSON object')
  }
  return data as Record<string, unknown>
}

/**
 * Set one top-level key of theme.json. Only that key's value is rewritten: the
 * rest of the file keeps its exact text, and the new value uses the file's
 * indentation. A missing key is appended as the last top-level key.
 *
 * @throws Error when theme.json is not a JSON object.
 */
export function setTopLevelValue(themeJson: string, key: string, value: unknown): string {
  parseThemeJson(themeJson)
  const eol = themeJson.includes('\r\n') ? '\r\n' : '\n'

  const indentMatch = themeJson.match(/\n([ \t]+)\S/)
  const indent = indentMatch ? indentMatch[1] : '  '
  // The value sits one level deep, so continuation lines get one extra indent.
  const text = JSON.stringify(value, null, indent).split('\n').join(`${eol}${indent}`)

  const span = findTopLevelValue(themeJson, key)
  if (span) {
    return themeJson.slice(0, span[0]) + text + themeJson.slice(span[1])
  }

  const close = themeJson.lastIndexOf('}')
  let last = close - 1
  while (last >= 0 && /\s/.test(themeJson[last])) last--
  const comma = themeJson[last] === '{' ? '' : ','
  return (
    themeJson.slice(0, last + 1) +
    `${comma}${eol}${indent}${JSON.stringify(key)}: ${text}${eol}` +
    themeJson.slice(close)
  )
}

export interface CustomTemplateEntry {
  name: string
  title: string
}

/**
 * Add a template to theme.json `customTemplates`, or replace the entry with the
 * same name in place. No `postTypes` is written, so WordPress applies its default.
 *
 * @throws Error when theme.json is not a JSON object.
 */
export function registerCustomTemplate(themeJson: string, entry: CustomTemplateEntry): string {
  const current = parseThemeJson(themeJson).customTemplates
  const list = Array.isArray(current) ? [...current] : []
  const registered = { name: entry.name, title: entry.title }
  const index = list.findIndex(
    (item) => item && typeof item === 'object' && (item as { name?: unknown }).name === entry.name
  )
  if (index === -1) list.push(registered)
  else list[index] = registered
  return setTopLevelValue(themeJson, 'customTemplates', list)
}
