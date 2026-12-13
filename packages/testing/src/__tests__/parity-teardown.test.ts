// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordParityResult } from '../parity/record'
import type { ParityPageResult } from '../parity/types'
import { writeParityReport } from '../parity-global-teardown'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'parity-teardown-'))
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rm(dir, { recursive: true, force: true })
})

const mismatch = (page: string, property: 'color' | 'font-size') => ({
  page,
  element: 'p',
  property,
  front: 'a',
  editor: 'b',
})

const first: ParityPageResult = {
  page: 'hero',
  checked: 10,
  mismatches: [mismatch('hero', 'color'), mismatch('hero', 'font-size')],
}
const second: ParityPageResult = { page: 'cta', checked: 5, mismatches: [mismatch('cta', 'color')] }

describe('recordParityResult', () => {
  it('appends one JSON line per result', async () => {
    await recordParityResult(join(dir, 'nested'), first)
    await recordParityResult(join(dir, 'nested'), second)
    const lines = (await readFile(join(dir, 'nested', 'results.jsonl'), 'utf8')).trim().split('\n')
    expect(lines.map((line) => JSON.parse(line))).toEqual([first, second])
  })
})

describe('writeParityReport', () => {
  it('merges results.jsonl into parity-report.json', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    await recordParityResult(dir, first)
    await recordParityResult(dir, second)

    const report = await writeParityReport(dir, {
      STRATAWP_PARITY_THEME: 'basic-theme',
      STRATAWP_PARITY_WP: '6.7',
    })

    expect(report.pages).toBe(2)
    expect(report.mismatched).toBe(first.mismatches.length + second.mismatches.length)
    expect(report.checked).toBe(15)
    expect(report.theme).toBe('basic-theme')
    expect(report.wordpress).toBe('6.7')
    const written = JSON.parse(await readFile(join(dir, 'parity-report.json'), 'utf8'))
    expect(written).toEqual(report)
  })

  it('appends the summary to GITHUB_STEP_SUMMARY when set', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const summary = join(dir, 'summary.md')
    await writeFile(summary, '# Earlier step\n')
    await recordParityResult(dir, first)

    await writeParityReport(dir, { GITHUB_STEP_SUMMARY: summary })

    const text = await readFile(summary, 'utf8')
    expect(text.startsWith('# Earlier step\n')).toBe(true)
    expect(text).toContain('| Page | Element | Property | Front | Editor |')
    expect(text).toContain('unknown on WordPress unknown: 2 mismatches across 1 pages')
    expect(log).not.toHaveBeenCalled()
  })

  it('writes an empty report when no results exist', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const report = await writeParityReport(join(dir, 'missing'), {})
    expect(report.pages).toBe(0)
    expect(report.mismatched).toBe(0)
    const written = JSON.parse(await readFile(join(dir, 'missing', 'parity-report.json'), 'utf8'))
    expect(written.pages).toBe(0)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('0 mismatches across 0 pages'))
  })
})
