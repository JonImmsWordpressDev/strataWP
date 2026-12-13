/**
 * Block-comment attribute JSON the way WordPress's serialize_block_attributes() writes it:
 * unescaped slashes and unicode, then `--`, `<`, `>`, `&` and `\"` as unicode escapes.
 */
export function serializeBlockAttributes(attrs: Record<string, unknown>): string {
  return JSON.stringify(attrs)
    .replaceAll(' ', '\\u2028')
    .replaceAll(' ', '\\u2029')
    .replaceAll('--', '\\u002d\\u002d')
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\\"', '\\u0022')
}
