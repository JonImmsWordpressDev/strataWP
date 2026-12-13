import type { FullConfig } from '@playwright/test'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildReport, renderSummary } from './parity/report'
import type { ParityPageResult, ParityReport } from './parity/types'

async function readResults(outputDir: string): Promise<ParityPageResult[]> {
  let text: string
  try {
    text = await readFile(join(outputDir, 'results.jsonl'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as ParityPageResult)
}

/**
 * Merges the per-test results into `<outputDir>/parity-report.json` and
 * publishes the summary to the GitHub job summary, or the console locally.
 */
export async function writeParityReport(
  outputDir: string,
  env: NodeJS.ProcessEnv
): Promise<ParityReport> {
  const report = buildReport(
    env.STRATAWP_PARITY_THEME ?? 'unknown',
    env.STRATAWP_PARITY_WP ?? 'unknown',
    await readResults(outputDir)
  )
  await mkdir(outputDir, { recursive: true })
  await writeFile(join(outputDir, 'parity-report.json'), `${JSON.stringify(report, null, 2)}\n`)

  const summary = renderSummary(report)
  if (env.GITHUB_STEP_SUMMARY) {
    await appendFile(env.GITHUB_STEP_SUMMARY, `${summary}\n`)
  } else {
    console.log(summary)
  }
  return report
}

export default async function parityGlobalTeardown(config: FullConfig): Promise<void> {
  await writeParityReport(String(config.metadata.parityOutputDir ?? 'parity-results'), process.env)
}
