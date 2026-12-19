import { test } from 'node:test'
import assert from 'node:assert/strict'

import { MISSING_GRACE_MS, REQUIRED_WORKFLOWS, evaluateRuns, main } from './check-release-ci.mjs'

const run = (file, status, conclusion, extra = {}) => ({
  path: `.github/workflows/${file}`,
  status,
  conclusion,
  html_url: `https://github.com/o/r/actions/runs/${file}`,
  created_at: '2026-12-18T10:00:00Z',
  ...extra,
})

const allPassed = () =>
  REQUIRED_WORKFLOWS.map((w) => run(w.path.split('/').pop(), 'completed', 'success'))

test('passes when every required workflow succeeded', () => {
  const runs = [...allPassed(), run('visual.yml', 'completed', 'failure')]
  assert.equal(evaluateRuns(runs).verdict, 'pass')
})

test('fails on a failed or cancelled required workflow', () => {
  const runs = allPassed()
  runs[1] = run('scaffold.yml', 'completed', 'failure')
  const { verdict, results } = evaluateRuns(runs)
  assert.equal(verdict, 'fail')
  assert.deepEqual(
    results.filter((r) => r.state === 'failed').map((r) => r.name),
    ['Scaffold from packed CLI']
  )
  runs[1] = run('scaffold.yml', 'completed', 'cancelled')
  assert.equal(evaluateRuns(runs).verdict, 'fail')
})

test('waits while a required workflow is still running', () => {
  const runs = allPassed()
  runs[2] = run('core-integration.yml', 'in_progress', null)
  assert.equal(evaluateRuns(runs).verdict, 'wait')
})

test('a failure beats a pending run, so it stops at once', () => {
  const runs = allPassed()
  runs[0] = run('ci.yml', 'completed', 'failure')
  runs[2] = run('core-integration.yml', 'queued', null)
  assert.equal(evaluateRuns(runs).verdict, 'fail')
})

test('a missing workflow is pending during the grace period, then a failure', () => {
  const runs = allPassed().filter((r) => !r.path.endsWith('a11y.yml'))
  assert.equal(evaluateRuns(runs, { elapsedMs: 0 }).verdict, 'wait')
  const later = evaluateRuns(runs, { elapsedMs: MISSING_GRACE_MS })
  assert.equal(later.verdict, 'fail')
  assert.equal(later.results.find((r) => r.state === 'missing').name, 'Accessibility (axe)')
})

test('judges a re-run by its newest run', () => {
  const runs = allPassed()
  runs.push(run('ci.yml', 'completed', 'failure', { created_at: '2026-12-18T09:00:00Z' }))
  assert.equal(evaluateRuns(runs).verdict, 'pass')
  runs.push(run('ci.yml', 'completed', 'failure', { created_at: '2026-12-18T11:00:00Z' }))
  assert.equal(evaluateRuns(runs).verdict, 'fail')
})

const env = { GITHUB_REPOSITORY: 'o/r', GITHUB_SHA: 'abc123', GH_TOKEN: 't' }

async function quiet(fn) {
  const log = console.log
  const error = console.error
  const lines = []
  console.log = (...a) => lines.push(a.join(' '))
  console.error = (...a) => lines.push(a.join(' '))
  try {
    return { code: await fn(), lines }
  } finally {
    console.log = log
    console.error = error
  }
}

test('main exits 0 after waiting for a running workflow to pass', async () => {
  let calls = 0
  let clock = 0
  const getRuns = async () => {
    calls++
    const runs = allPassed()
    if (calls === 1) runs[0] = run('ci.yml', 'in_progress', null)
    return runs
  }
  const { code } = await quiet(() =>
    main([], env, { getRuns, sleep: async (ms) => (clock += ms), now: () => clock })
  )
  assert.equal(code, 0)
  assert.equal(calls, 2)
})

test('main exits 1 when a required workflow failed, naming it', async () => {
  const runs = allPassed()
  runs[3] = run('a11y.yml', 'completed', 'failure')
  const { code, lines } = await quiet(() => main([], env, { getRuns: async () => runs }))
  assert.equal(code, 1)
  assert.ok(lines.some((l) => l.includes('Not publishing')))
  assert.ok(lines.some((l) => l.includes('Accessibility (axe): failure')))
})

test('main exits 1 when runs do not finish before the timeout', async () => {
  let clock = 0
  const runs = allPassed()
  runs[1] = run('scaffold.yml', 'queued', null)
  const { code, lines } = await quiet(() =>
    main(['--timeout-minutes', '3', '--interval-seconds', '60'], env, {
      getRuns: async () => runs,
      sleep: async (ms) => (clock += ms),
      now: () => clock,
    })
  )
  assert.equal(code, 1)
  assert.ok(lines.some((l) => l.includes('did not finish in time')))
})

test('main needs the repository, commit and token', async () => {
  const { code } = await quiet(() => main([], { GITHUB_SHA: 'x' }, { getRuns: async () => [] }))
  assert.equal(code, 1)
})
