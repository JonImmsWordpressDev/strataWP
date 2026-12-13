import { appendFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { ParityPageResult } from './types'

/** Appends one page's result to `<outputDir>/results.jsonl`, for the global teardown to merge. */
export async function recordParityResult(
  outputDir: string,
  result: ParityPageResult
): Promise<void> {
  await mkdir(outputDir, { recursive: true })
  await appendFile(join(outputDir, 'results.jsonl'), `${JSON.stringify(result)}\n`, 'utf8')
}
