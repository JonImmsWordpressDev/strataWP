#!/usr/bin/env node
/**
 * Check production dependencies for published advisories at or above a
 * severity level, minus the ones accepted on purpose in audit-allowlist.json.
 *
 * Usage:
 *   node scripts/audit-prod.mjs [--level high] [--allowlist audit-allowlist.json]
 *     [--input audit.json]
 *
 * Without `--input` it runs `pnpm audit --prod --json`. Each allowlist entry
 * needs a GHSA id, a reason and an expiry date (YYYY-MM-DD); an expired entry
 * stops covering its advisory, and a malformed one is an error. The report is
 * printed and appended to $GITHUB_STEP_SUMMARY when that is set.
 *
 * Exit codes: 0 no unaccepted findings, 1 unaccepted findings or expired
 * entries, 2 the audit or the allowlist could not be read.
 */

import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const SEVERITIES = ['info', 'low', 'moderate', 'high', 'critical']
const GHSA = /^GHSA(-[0-9a-z]{4}){3}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Validate the allowlist. Returns the usable entries and one error per bad entry. */
export function parseAllowlist(data) {
  const errors = []
  const entries = []
  const list = data?.advisories
  if (!Array.isArray(list)) {
    return { entries, errors: ['allowlist must be an object with an "advisories" array'] }
  }
  const seen = new Set()
  list.forEach((entry, i) => {
    const where = `advisories[${i}]`
    const id = typeof entry?.id === 'string' ? entry.id.trim() : ''
    const reason = typeof entry?.reason === 'string' ? entry.reason.trim() : ''
    const expires = typeof entry?.expires === 'string' ? entry.expires.trim() : ''
    const problems = []
    if (!GHSA.test(id)) problems.push('"id" must be a GHSA id such as GHSA-xxxx-xxxx-xxxx')
    if (!reason) problems.push('"reason" is required')
    if (!DATE.test(expires) || Number.isNaN(Date.parse(`${expires}T00:00:00Z`))) {
      problems.push('"expires" must be a date as YYYY-MM-DD')
    }
    if (id && seen.has(id)) problems.push(`${id} is listed more than once`)
    if (problems.length) {
      errors.push(`${where}${id ? ` (${id})` : ''}: ${problems.join('; ')}`)
      return
    }
    seen.add(id)
    entries.push({ id, reason, expires })
  })
  return { entries, errors }
}

/** Advisories at or above `level` from `pnpm audit --json` output, one per advisory. */
export function findingsFromAudit(audit, level = 'high') {
  const min = SEVERITIES.indexOf(level)
  if (min < 0) throw new Error(`unknown severity level: ${level}`)
  const advisories = Object.values(audit?.advisories ?? {})
  return advisories
    .filter((a) => SEVERITIES.indexOf(a.severity) >= min)
    .map((a) => ({
      id: a.github_advisory_id || String(a.id),
      module: a.module_name,
      severity: a.severity,
      title: a.title,
      url: a.url,
      vulnerable: a.vulnerable_versions,
      patched: a.patched_versions,
      paths: [...new Set((a.findings ?? []).flatMap((f) => f.paths ?? []))],
    }))
    .sort(
      (x, y) =>
        SEVERITIES.indexOf(y.severity) - SEVERITIES.indexOf(x.severity) ||
        x.module.localeCompare(y.module) ||
        x.id.localeCompare(y.id)
    )
}

/**
 * Split findings into blocking and accepted. An entry counts through the end of
 * its expiry day (UTC). Expired entries are returned so they can be renewed or
 * removed; entries matching nothing are returned as unused.
 */
export function applyAllowlist(findings, entries, today = new Date()) {
  const day = today.toISOString().slice(0, 10)
  const live = new Map()
  const expired = []
  for (const entry of entries) {
    if (entry.expires < day) expired.push(entry)
    else live.set(entry.id, entry)
  }
  const blocking = []
  const accepted = []
  const used = new Set()
  for (const finding of findings) {
    const entry = live.get(finding.id)
    if (entry) {
      accepted.push({ ...finding, reason: entry.reason, expires: entry.expires })
      used.add(entry.id)
    } else {
      blocking.push(finding)
    }
  }
  const unused = [...live.values()].filter((e) => !used.has(e.id))
  return { blocking, accepted, expired, unused }
}

const cell = (value) =>
  String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/</g, '&lt;')
    .replace(/\s+/g, ' ')
    .trim()

/** Markdown report for the console and the job summary. */
export function renderSummary({ level, blocking, accepted, expired, unused, errors = [] }) {
  const lines = [`## Production dependency audit (${level} and above)`, '']
  if (errors.length) {
    lines.push('**Allowlist errors**', '', ...errors.map((e) => `- ${cell(e)}`), '')
  }
  if (!blocking.length) {
    lines.push(`No unaccepted ${level} or critical advisories.`, '')
  } else {
    lines.push(
      `**${blocking.length} unaccepted ${blocking.length === 1 ? 'advisory' : 'advisories'}**`,
      '',
      '| Severity | Package | Advisory | Fixed in | Via |',
      '| --- | --- | --- | --- | --- |'
    )
    for (const f of blocking) {
      const via = f.paths.length
        ? `${cell(f.paths[0])}${f.paths.length > 1 ? ` (+${f.paths.length - 1} more)` : ''}`
        : ''
      lines.push(
        `| ${f.severity} | ${cell(f.module)} ${cell(f.vulnerable)} | [${f.id}](${f.url}) ${cell(f.title)} | ${cell(f.patched)} | ${via} |`
      )
    }
    lines.push('')
  }
  if (accepted.length) {
    lines.push('**Accepted in audit-allowlist.json**', '')
    for (const f of accepted) {
      lines.push(
        `- ${f.id} (${cell(f.module)}, ${f.severity}), until ${f.expires}: ${cell(f.reason)}`
      )
    }
    lines.push('')
  }
  if (expired.length) {
    lines.push('**Expired allowlist entries** (renew with a new date or remove)', '')
    for (const e of expired) lines.push(`- ${e.id}, expired ${e.expires}: ${cell(e.reason)}`)
    lines.push('')
  }
  if (unused.length) {
    lines.push('**Allowlist entries that match nothing** (safe to remove)', '')
    for (const e of unused) lines.push(`- ${e.id}`)
    lines.push('')
  }
  return lines.join('\n')
}

function arg(argv, name, fallback) {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}

function runAudit(cwd) {
  const res = spawnSync('pnpm', ['audit', '--prod', '--json'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (res.error) throw res.error
  try {
    return JSON.parse(res.stdout)
  } catch {
    throw new Error(`pnpm audit did not return JSON (exit ${res.status}): ${res.stderr.trim()}`)
  }
}

function main(argv) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const level = arg(argv, 'level', 'high')
  const allowlistPath = path.resolve(root, arg(argv, 'allowlist', 'audit-allowlist.json'))
  const input = arg(argv, 'input')

  let audit
  let allowlist = { advisories: [] }
  try {
    audit = input ? JSON.parse(readFileSync(input, 'utf8')) : runAudit(root)
    if (audit?.error) throw new Error(`pnpm audit failed: ${JSON.stringify(audit.error)}`)
    if (existsSync(allowlistPath)) allowlist = JSON.parse(readFileSync(allowlistPath, 'utf8'))
  } catch (err) {
    console.error(err.message)
    return 2
  }

  const { entries, errors } = parseAllowlist(allowlist)
  const findings = findingsFromAudit(audit, level)
  const result = applyAllowlist(findings, entries)
  const report = renderSummary({ level, errors, ...result })

  console.log(report)
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`)

  if (errors.length) return 2
  return result.blocking.length || result.expired.length ? 1 : 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
