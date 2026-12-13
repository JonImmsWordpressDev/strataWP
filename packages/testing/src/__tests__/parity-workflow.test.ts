// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

const workflow = readFileSync(
  resolve(__dirname, '../../../../.github/workflows/parity.yml'),
  'utf8'
)

describe('parity workflow', () => {
  it('runs parity strictly and blocks the merge', () => {
    expect(workflow).not.toMatch(/continue-on-error/)
    const step = workflow.slice(workflow.indexOf('- name: Editor parity'))
    expect(step.split('\n- name:')[0]).toContain("STRATAWP_PARITY_STRICT: '1'")
  })

  it('fails when the parity report is missing', () => {
    const step = workflow.slice(workflow.indexOf('parity report is missing'))
    const body = step.split('- name:')[0]
    expect(body).toContain('::error::')
    expect(body).toContain('exit 1')
    expect(body).not.toContain('::warning::')
  })

  it('keeps the full matrix', () => {
    expect(workflow).toContain('theme: [basic-theme, advanced-theme, store-theme]')
    expect(workflow).toContain("wp: ['6.7', 'latest']")
  })
})
