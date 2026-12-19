#!/usr/bin/env node
/**
 * Release gate for publish-npm.yml: exits 0 only when every required workflow
 * passed on the commit being published.
 *
 *   node scripts/check-release-ci.mjs [--timeout-minutes 90] [--interval-seconds 60]
 *
 * Reads GITHUB_REPOSITORY, GITHUB_SHA and GH_TOKEN (or GITHUB_TOKEN) from the
 * environment. Runs still queued or in progress are waited for, up to the
 * timeout. A required workflow with no run on the commit counts as pending for
 * the first few minutes (a tag pushed together with main), then as a failure,
 * so a tag on a commit CI never ran on publishes nothing.
 */
import { fileURLToPath } from 'node:url'

/** The workflows a release commit must pass, by file. */
export const REQUIRED_WORKFLOWS = [
  { path: '.github/workflows/ci.yml', name: 'CI' },
  { path: '.github/workflows/scaffold.yml', name: 'Scaffold from packed CLI' },
  { path: '.github/workflows/core-integration.yml', name: 'Core integration (WordPress)' },
  { path: '.github/workflows/a11y.yml', name: 'Accessibility (axe)' },
]

/** How long a required workflow may have no run at all before that is a failure. */
export const MISSING_GRACE_MS = 5 * 60 * 1000

function newest(runs) {
  return runs.reduce((a, b) => {
    const byTime = Date.parse(b.created_at ?? 0) - Date.parse(a.created_at ?? 0)
    if (byTime !== 0) return byTime > 0 ? b : a
    return (b.run_attempt ?? 1) > (a.run_attempt ?? 1) ? b : a
  })
}

/**
 * The state of each required workflow on a commit, from the Actions runs API.
 * A workflow re-run on the same commit is judged by its newest run.
 */
export function evaluateRuns(runs, { required = REQUIRED_WORKFLOWS, elapsedMs = 0 } = {}) {
  const results = required.map(({ path, name }) => {
    const mine = runs.filter((run) => run.path === path || run.path?.startsWith(`${path}@`))
    if (mine.length === 0) {
      return { name, state: elapsedMs < MISSING_GRACE_MS ? 'pending' : 'missing' }
    }
    const run = newest(mine)
    if (run.status !== 'completed') return { name, state: 'pending', url: run.html_url }
    if (run.conclusion === 'success') return { name, state: 'passed', url: run.html_url }
    return { name, state: 'failed', conclusion: run.conclusion, url: run.html_url }
  })
  const failed = results.filter((r) => r.state === 'failed' || r.state === 'missing')
  const pending = results.filter((r) => r.state === 'pending')
  return {
    results,
    verdict: failed.length > 0 ? 'fail' : pending.length > 0 ? 'wait' : 'pass',
  }
}

export function describe(result) {
  if (result.state === 'missing') return `${result.name}: no run on this commit`
  if (result.state === 'failed') return `${result.name}: ${result.conclusion} (${result.url})`
  if (result.state === 'pending')
    return `${result.name}: not finished${result.url ? ` (${result.url})` : ''}`
  return `${result.name}: passed`
}

async function fetchRuns({ repository, sha, token, apiUrl }) {
  const runs = []
  for (let page = 1; page <= 10; page++) {
    const url = `${apiUrl}/repos/${repository}/actions/runs?head_sha=${sha}&per_page=100&page=${page}`
    const res = await fetch(url, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
      },
    })
    if (!res.ok) throw new Error(`GitHub API ${res.status} for ${url}`)
    const body = await res.json()
    runs.push(...body.workflow_runs)
    if (body.workflow_runs.length < 100) break
  }
  return runs
}

function option(args, name, fallback) {
  const i = args.indexOf(name)
  if (i === -1) return fallback
  const value = Number(args[i + 1])
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} needs a number`)
  return value
}

export async function main(
  args,
  env = process.env,
  { getRuns = fetchRuns, sleep, now = Date.now } = {}
) {
  const repository = env.GITHUB_REPOSITORY
  const sha = env.GITHUB_SHA
  const token = env.GH_TOKEN || env.GITHUB_TOKEN
  if (!repository || !sha || !token) {
    console.error('check-release-ci: GITHUB_REPOSITORY, GITHUB_SHA and GH_TOKEN are required')
    return 1
  }
  const timeoutMs = option(args, '--timeout-minutes', 90) * 60 * 1000
  const intervalMs = option(args, '--interval-seconds', 60) * 1000
  const wait = sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  const apiUrl = env.GITHUB_API_URL || 'https://api.github.com'

  const started = now()
  for (;;) {
    const elapsedMs = now() - started
    const { results, verdict } = evaluateRuns(await getRuns({ repository, sha, token, apiUrl }), {
      elapsedMs,
    })
    if (verdict === 'pass') {
      console.log(`Required checks passed on ${sha}:`)
      for (const r of results) console.log(`  ${describe(r)}`)
      return 0
    }
    if (verdict === 'fail' || elapsedMs + intervalMs > timeoutMs) {
      const why = verdict === 'fail' ? 'did not pass' : 'did not finish in time'
      console.error(`Not publishing: required checks ${why} on ${sha}.`)
      for (const r of results) console.error(`  ${describe(r)}`)
      console.error('Fix main (or re-run the failed workflow), then re-run this workflow.')
      return 1
    }
    const waiting = results.filter((r) => r.state === 'pending').map((r) => r.name)
    console.log(`Waiting for ${waiting.join(', ')}...`)
    await wait(intervalMs)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code
    },
    (error) => {
      console.error(`check-release-ci: ${error.message}`)
      process.exitCode = 1
    }
  )
}
