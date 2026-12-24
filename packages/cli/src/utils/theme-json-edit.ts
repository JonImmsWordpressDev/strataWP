/**
 * Minimal-diff edits of a theme.json text. Pure: no fs, console or process calls.
 */

/** The widest line a list may take before it is split, as in the themes' Prettier rules. */
const PRINT_WIDTH = 100

/**
 * `JSON.stringify`, but a list of strings stays on one line when it fits, as Prettier
 * writes it. `prefix` is the indentation of the line the value starts on.
 */
function serialize(value: unknown, unit: string, prefix: string, eol: string): string {
  const lines = JSON.stringify(value, null, unit).split('\n')
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const end = lines[i].endsWith('[') ? lines.findIndex((l, j) => j > i && /^\s*\]/.test(l)) : -1
    const items = end === -1 ? [] : lines.slice(i + 1, end).map((l) => l.trim())
    const joined = `${lines[i]}${items.join(' ')}${lines[end]?.trim() ?? ''}`
    const plain =
      items.length > 0 &&
      items.every((item) => item.startsWith('"') && !/^"(?:[^"\\]|\\.)*":/.test(item))
    if (plain && prefix.length + joined.length <= PRINT_WIDTH) {
      out.push(joined)
      i = end
    } else {
      out.push(lines[i])
    }
  }
  return out.join(`${eol}${prefix}`)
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
  const text = serialize(value, indent, indent, eol)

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

/**
 * Add an entry to a top-level list of named entries (`templateParts`,
 * `customTemplates`), or replace the entry with the same name in place.
 *
 * @throws Error when theme.json is not a JSON object.
 */
export function setNamedEntry<T extends { name: string }>(
  themeJson: string,
  key: string,
  entry: T
): string {
  const current = parseThemeJson(themeJson)[key]
  const entries: unknown[] = Array.isArray(current) ? [...current] : []
  const index = entries.findIndex(
    (item) => item && typeof item === 'object' && (item as { name?: unknown }).name === entry.name
  )
  if (index === -1) entries.push(entry)
  else entries[index] = entry
  return setTopLevelValue(themeJson, key, entries)
}

interface ObjectMember {
  key: string
  keyStart: number
  valueStart: number
  valueEnd: number
}

function skipSpace(text: string, i: number): number {
  while (i < text.length && /\s/.test(text[i])) i++
  return i
}

/** The direct members of the object whose `{` is at `open`, and the index of its `}`. */
function objectMembers(text: string, open: number): { members: ObjectMember[]; close: number } {
  const members: ObjectMember[] = []
  let i = skipSpace(text, open + 1)
  while (i < text.length && text[i] !== '}') {
    const keyStart = i
    const keyEnd = skipString(text, i)
    const key = JSON.parse(text.slice(keyStart, keyEnd)) as string
    i = skipSpace(text, keyEnd) + 1 // past ':'
    const valueStart = skipSpace(text, i)
    const valueEnd = skipValue(text, valueStart)
    members.push({ key, keyStart, valueStart, valueEnd })
    i = skipSpace(text, valueEnd)
    if (text[i] === ',') i = skipSpace(text, i + 1)
  }
  return { members, close: i }
}

/** The whitespace that starts the line holding `pos`. */
function lineIndent(text: string, pos: number): string {
  const lineStart = text.lastIndexOf('\n', pos - 1) + 1
  let end = lineStart
  while (end < pos && (text[end] === ' ' || text[end] === '\t')) end++
  return text.slice(lineStart, end)
}

/**
 * Set the value at a nested key path, such as `['settings', 'color', 'palette']`. Only that
 * value's text is rewritten, in the file's indentation; every other byte is kept. Missing
 * objects on the path are created as the last key of their parent. A non-object value in
 * the middle of the path is replaced by an object.
 *
 * @throws Error when theme.json is not a JSON object, or the path is empty.
 */
export function setValueAtPath(themeJson: string, keys: string[], value: unknown): string {
  parseThemeJson(themeJson)
  if (keys.length === 0) throw new Error('setValueAtPath needs at least one key')
  const eol = themeJson.includes('\r\n') ? '\r\n' : '\n'
  const unit = themeJson.match(/\n([ \t]+)\S/)?.[1] ?? '  '
  const nest = (rest: string[]): unknown =>
    rest.reduceRight<unknown>((inner, key) => ({ [key]: inner }), value)

  let open = skipSpace(themeJson, 0)
  for (let k = 0; k < keys.length; k++) {
    const { members, close } = objectMembers(themeJson, open)
    // JSON.parse keeps the last of duplicate keys, so edit that one.
    const member = [...members].reverse().find((m) => m.key === keys[k])
    const rest = keys.slice(k + 1)

    if (member && (rest.length === 0 || themeJson[member.valueStart] !== '{')) {
      const text = serialize(
        rest.length === 0 ? value : nest(rest),
        unit,
        lineIndent(themeJson, member.keyStart),
        eol
      )
      return themeJson.slice(0, member.valueStart) + text + themeJson.slice(member.valueEnd)
    }
    if (member) {
      open = member.valueStart
      continue
    }

    const memberIndent =
      members.length > 0
        ? lineIndent(themeJson, members[0].keyStart)
        : lineIndent(themeJson, open) + unit
    const line = `${memberIndent}${JSON.stringify(keys[k])}: ${serialize(nest(rest), unit, memberIndent, eol)}`
    if (members.length > 0) {
      const at = members[members.length - 1].valueEnd
      return themeJson.slice(0, at) + `,${eol}${line}` + themeJson.slice(at)
    }
    return (
      themeJson.slice(0, open + 1) +
      `${eol}${line}${eol}${lineIndent(themeJson, open)}` +
      themeJson.slice(close)
    )
  }
  return themeJson
}

/**
 * Remove the member at a nested key path. Only that member's text (and the comma that joined
 * it) is removed; every other byte is kept. A path that does not exist leaves the text as it is.
 *
 * @throws Error when the text is not a JSON object, or the path is empty.
 */
export function removeValueAtPath(json: string, keys: string[]): string {
  parseThemeJson(json)
  if (keys.length === 0) throw new Error('removeValueAtPath needs at least one key')
  let open = skipSpace(json, 0)
  for (let k = 0; k < keys.length; k++) {
    const { members, close } = objectMembers(json, open)
    const index = members.map((m) => m.key).lastIndexOf(keys[k])
    if (index === -1) return json
    const member = members[index]
    if (k < keys.length - 1) {
      if (json[member.valueStart] !== '{') return json
      open = member.valueStart
      continue
    }
    if (index < members.length - 1) {
      return json.slice(0, member.keyStart) + json.slice(members[index + 1].keyStart)
    }
    if (index > 0) {
      return json.slice(0, members[index - 1].valueEnd) + json.slice(member.valueEnd)
    }
    return json.slice(0, open + 1) + json.slice(close)
  }
  return json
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
