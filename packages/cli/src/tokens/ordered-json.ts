/**
 * A JSON reader that keeps object key order exactly as written. `JSON.parse` moves
 * integer-like keys (a spacing slug such as "20") to the front of an object, which would
 * reorder presets. Objects come back as `Map`s; arrays and scalars as usual.
 */

export type OrderedJson = string | number | boolean | null | OrderedJson[] | OrderedObject
export type OrderedObject = Map<string, OrderedJson>

export function isOrderedObject(value: unknown): value is OrderedObject {
  return value instanceof Map
}

/**
 * Parse JSON text, keeping key order.
 *
 * @throws Error when the text is not valid JSON.
 */
export function parseOrderedJson(text: string): OrderedJson {
  // JSON.parse validates the text and gives the standard error message.
  JSON.parse(text)
  let i = 0

  const space = () => {
    while (i < text.length && /\s/.test(text[i])) i++
  }

  const string = (): string => {
    const start = i
    i++
    while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1
    i++
    return JSON.parse(text.slice(start, i)) as string
  }

  const value = (): OrderedJson => {
    space()
    const ch = text[i]
    if (ch === '{') {
      i++
      const map: OrderedObject = new Map()
      space()
      if (text[i] === '}') {
        i++
        return map
      }
      for (;;) {
        space()
        const key = string()
        space()
        i++ // ':'
        map.set(key, value())
        space()
        if (text[i++] === '}') return map
      }
    }
    if (ch === '[') {
      i++
      const list: OrderedJson[] = []
      space()
      if (text[i] === ']') {
        i++
        return list
      }
      for (;;) {
        list.push(value())
        space()
        if (text[i++] === ']') return list
      }
    }
    if (ch === '"') return string()
    const start = i
    while (i < text.length && !/[\s,\]}]/.test(text[i])) i++
    return JSON.parse(text.slice(start, i)) as OrderedJson
  }

  return value()
}

/** Convert ordered JSON to plain values (objects keep insertion order for non-integer keys). */
export function toPlain(value: OrderedJson): unknown {
  if (Array.isArray(value)) return value.map(toPlain)
  if (isOrderedObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [key, item] of value) out[key] = toPlain(item)
    return out
  }
  return value
}
