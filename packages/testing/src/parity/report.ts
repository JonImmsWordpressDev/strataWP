import type { ParityPageResult, ParityReport } from './types'

export function buildReport(
  theme: string,
  wordpress: string,
  results: ParityPageResult[]
): ParityReport {
  const byProperty: Record<string, number> = {}
  let checked = 0
  let mismatched = 0
  for (const result of results) {
    checked += result.checked
    mismatched += result.mismatches.length
    for (const m of result.mismatches) byProperty[m.property] = (byProperty[m.property] ?? 0) + 1
  }
  return { theme, wordpress, pages: results.length, checked, mismatched, byProperty, results }
}

const cell = (value: string | null): string =>
  (value ?? '-').replace(/\|/g, '\\|').replace(/\n/g, ' ')

/** Renders a markdown table of the first `limit` mismatches plus a totals line. */
export function renderSummary(report: ParityReport, limit = 25): string {
  const all = report.results.flatMap((r) => r.mismatches)
  const lines = [
    '| Page | Element | Property | Front | Editor |',
    '| --- | --- | --- | --- | --- |',
    ...all
      .slice(0, limit)
      .map(
        (m) =>
          `| ${cell(m.page)} | ${cell(m.element)} | ${m.property} | ${cell(m.front)} | ${cell(m.editor)} |`
      ),
    '',
  ]
  const shown = Math.min(limit, all.length)
  const more = all.length > shown ? ` (showing ${shown})` : ''
  lines.push(
    `${report.theme} on WordPress ${report.wordpress}: ${report.mismatched} mismatches across ${report.pages} pages, ${report.checked} checks${more}.`
  )
  return lines.join('\n')
}
