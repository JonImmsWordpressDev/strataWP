import { describe, expect, it } from 'vitest'
import { serializeBlockAttributes } from '../serialize'

describe('serializeBlockAttributes', () => {
  it('escapes the characters WordPress escapes', () => {
    expect(serializeBlockAttributes({ a: '<x>--&"y"' })).toBe(
      '{"a":"\\u003cx\\u003e\\u002d\\u002d\\u0026\\u0022y\\u0022"}'
    )
  })

  it('keeps slashes and unicode as they are', () => {
    expect(serializeBlockAttributes({ url: 'https://example.com/a/' })).toBe(
      '{"url":"https://example.com/a/"}'
    )
    expect(serializeBlockAttributes({ t: 'café' })).toBe('{"t":"café"}')
  })

  it('escapes backslashes like WordPress, so the result stays valid JSON', () => {
    const cases = [
      { a: 'x\\' },
      { path: 'C:\\dir\\', b: 'after' },
      { a: '<x>--&"y"\\ \u2028\u2029 é/' },
      { a: ['--', '---', '\\"', '\\\\'] },
    ]
    for (const input of cases) {
      const out = serializeBlockAttributes(input)
      expect(JSON.parse(out)).toEqual(input)
    }
    expect(serializeBlockAttributes({ a: 'x\\' })).toBe('{"a":"x\\u005c"}')
  })

  it('maps every WordPress entry', () => {
    expect(serializeBlockAttributes({ a: '\\' })).toBe('{"a":"\\u005c"}')
    expect(serializeBlockAttributes({ a: '--' })).toBe('{"a":"\\u002d\\u002d"}')
    expect(serializeBlockAttributes({ a: '<>&' })).toBe('{"a":"\\u003c\\u003e\\u0026"}')
    expect(serializeBlockAttributes({ a: '"' })).toBe('{"a":"\\u0022"}')
    expect(serializeBlockAttributes({ a: '\u2028\u2029' })).toBe('{"a":"\\u2028\\u2029"}')
  })
})
