import { describe, expect, it } from 'vitest'
import { normalise, sha256, stableStringify } from '../hash'

describe('hash', () => {
  it('normalises line endings, trailing whitespace and trailing newlines', () => {
    expect(normalise('a \r\nb\t\n\n')).toBe('a\nb')
    expect(normalise('a\rb')).toBe('a\nb')
  })

  it('sorts object keys recursively and keeps array order', () => {
    expect(stableStringify({ b: 1, a: { d: 1, c: 2 } })).toBe('{"a":{"c":2,"d":1},"b":1}')
    expect(stableStringify([{ b: 1, a: 2 }, 3])).toBe('[{"a":2,"b":1},3]')
  })

  it('hashes to lowercase hex sha256', () => {
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  })
})
