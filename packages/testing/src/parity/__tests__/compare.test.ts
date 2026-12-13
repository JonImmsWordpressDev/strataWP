// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { compareSnapshots, countChecked, normalizeValue, validityMismatches } from '../index'
import type { StyleSnapshot } from '../index'

describe('normalizeValue', () => {
  it('normalises font-family quotes, case and spacing', () => {
    expect(normalizeValue('font-family', '"Outfit", sans-serif')).toBe(
      normalizeValue('font-family', 'outfit,sans-serif')
    )
  })

  it('normalises colours to rgb()', () => {
    expect(normalizeValue('color', 'rgba(17, 24, 39, 1)')).toBe('rgb(17, 24, 39)')
    expect(normalizeValue('color', 'rgb(17,24,39)')).toBe('rgb(17, 24, 39)')
  })

  it('rounds px lengths to 0.5px', () => {
    expect(normalizeValue('max-width', '639.7px')).toBe('639.5px')
    expect(normalizeValue('max-width', 'none')).toBe('none')
  })
})

describe('compareSnapshots', () => {
  it('reports a differing property once per element', () => {
    const front: StyleSnapshot = { root: { 'font-family': 'Outfit' } }
    const editor: StyleSnapshot = { root: { 'font-family': 'system-ui' } }
    expect(compareSnapshots('p1', front, editor)).toEqual([
      {
        page: 'p1',
        element: 'root',
        property: 'font-family',
        front: 'outfit',
        editor: 'system-ui',
      },
    ])
  })

  it('treats an element missing on both sides as no mismatch', () => {
    expect(compareSnapshots('p1', { h1: null }, { h1: null })).toEqual([])
  })

  it('reports an element present on one side only as missing', () => {
    const front: StyleSnapshot = { button: { color: 'rgb(0, 0, 0)' } }
    const editor: StyleSnapshot = { button: null }
    expect(compareSnapshots('p1', front, editor)).toEqual([
      { page: 'p1', element: 'button', property: 'missing', front: 'present', editor: null },
    ])
  })

  it('ignores a property absent from either snapshot', () => {
    const front: StyleSnapshot = { root: { color: 'rgb(0, 0, 0)', 'font-size': '16px' } }
    const editor: StyleSnapshot = { root: { color: 'rgb(0, 0, 0)' } }
    expect(compareSnapshots('p1', front, editor)).toEqual([])
  })

  it('counts checked pairs plus one missing check per present element', () => {
    const front: StyleSnapshot = { root: { color: 'rgb(0, 0, 0)', 'font-size': '16px' }, h1: null }
    const editor: StyleSnapshot = { root: { color: 'rgb(0, 0, 0)' }, h1: null }
    expect(countChecked(front, editor)).toBe(2)
  })
})

describe('validityMismatches', () => {
  it('reports each invalid block as a validity mismatch', () => {
    expect(validityMismatches('p1', ['core/cover'])).toEqual([
      {
        page: 'p1',
        element: 'block:core/cover',
        property: 'validity',
        front: 'valid',
        editor: 'invalid',
      },
    ])
  })
})
