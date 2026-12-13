// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { buildReport, renderSummary } from '../index'
import type { Mismatch, ParityPageResult } from '../index'

const mismatch = (page: string, n: number, property: Mismatch['property']): Mismatch => ({
  page,
  element: `el${n}`,
  property,
  front: 'a',
  editor: 'b',
})

describe('buildReport', () => {
  it('totals checked and mismatched counts and groups by property', () => {
    const results: ParityPageResult[] = [
      {
        page: 'a',
        checked: 10,
        mismatches: [mismatch('a', 1, 'color'), mismatch('a', 2, 'font-size')],
      },
      { page: 'b', checked: 5, mismatches: [mismatch('b', 1, 'color')] },
    ]
    const report = buildReport('basic-theme', '6.8', results)
    expect(report).toMatchObject({
      theme: 'basic-theme',
      wordpress: '6.8',
      pages: 2,
      checked: 15,
      mismatched: 3,
      byProperty: { color: 2, 'font-size': 1 },
    })
  })
})

describe('renderSummary', () => {
  it('renders a markdown summary with totals and at most limit rows', () => {
    const results: ParityPageResult[] = [
      {
        page: 'a',
        checked: 40,
        mismatches: Array.from({ length: 15 }, (_, i) => mismatch('a', i, 'color')),
      },
      {
        page: 'b',
        checked: 40,
        mismatches: Array.from({ length: 15 }, (_, i) => mismatch('b', i, 'color')),
      },
    ]
    const out = renderSummary(buildReport('t', '6.8', results))
    expect(out).toContain('| Page | Element | Property | Front | Editor |')
    const rows = out.split('\n').filter((l) => /^\| (a|b) \|/.test(l))
    expect(rows).toHaveLength(25)
    expect(out).toMatch(/30 mismatches across 2 pages/)
  })
})
