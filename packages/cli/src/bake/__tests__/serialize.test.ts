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
})
