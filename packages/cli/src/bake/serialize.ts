// WordPress's serialize_block_attributes() map, applied in one longest-match pass (PHP strtr).
// U+2028 and U+2029 are escaped by PHP's JSON encoder.
const ESCAPES: Record<string, string> = {
  '\\\\': '\\u005c',
  '--': '\\u002d\\u002d',
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\\"': '\\u0022',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
}

/**
 * Block-comment attribute JSON the way WordPress writes it: unescaped slashes and unicode, then
 * `\\`, `--`, `<`, `>`, `&` and `\"` as unicode escapes in a single pass.
 */
export function serializeBlockAttributes(attrs: Record<string, unknown>): string {
  return JSON.stringify(attrs).replace(/\\\\|--|<|>|&|\\"|\u2028|\u2029/g, (m) => ESCAPES[m])
}
