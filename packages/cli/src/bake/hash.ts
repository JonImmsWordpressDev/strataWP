import { createHash } from 'node:crypto'

/** Line endings to LF, trailing spaces and tabs off each line, trailing newlines off the end. */
export function normalise(content: string): string {
  return content
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n+$/, '')
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as object).sort()) {
      out[key] = sortKeys((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

/** JSON with object keys sorted recursively. Array order is kept. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value))
}
