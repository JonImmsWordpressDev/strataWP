import { describe, expect, it } from 'vitest'
import { generateBlock, toBlockNamespace } from '../generators/block'

const base = { namespace: 'acme', category: 'common', styleFramework: 'none' as const }

describe('generateBlock names', () => {
  it.each(['Hero', 'feature card', 'card-2'])('accepts %s', (name) => {
    expect(() => generateBlock({ ...base, name })).not.toThrow()
  })

  it.each(['2col', 'Hero!', 'café', '-hero', ''])('refuses %s', (name) => {
    expect(() => generateBlock({ ...base, name })).toThrow(/can't be a block name/)
  })

  it('refuses an invalid namespace', () => {
    expect(() => generateBlock({ ...base, name: 'hero', namespace: '@acme/theme' })).toThrow(
      /can't be a block namespace/
    )
  })
})

describe('toBlockNamespace', () => {
  it.each([
    ['strata-basic', 'strata-basic'],
    ['@acme/my-theme', 'my-theme'],
    ['My_Theme', 'my-theme'],
    ['  Theme 2  ', 'theme-2'],
    ['2theme', 'theme'],
  ])('%s -> %s', (input, expected) => {
    expect(toBlockNamespace(input)).toBe(expected)
  })

  it.each([undefined, '', '123', '@scope/'])('gives null for %s', (input) => {
    expect(toBlockNamespace(input)).toBeNull()
  })
})
