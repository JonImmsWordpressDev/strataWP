import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { applyAllowlist, findingsFromAudit, parseAllowlist, renderSummary } from './audit-prod.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const audit = {
  advisories: {
    1: {
      id: 1,
      github_advisory_id: 'GHSA-aaaa-bbbb-cccc',
      module_name: 'left-pad',
      severity: 'high',
      title: 'Pads | too much',
      url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc',
      vulnerable_versions: '<1.3.1',
      patched_versions: '>=1.3.1',
      findings: [{ paths: ['packages__cli>left-pad'] }, { paths: ['packages__sync>left-pad'] }],
    },
    2: {
      id: 2,
      github_advisory_id: 'GHSA-cccc-dddd-ffff',
      module_name: 'yaml',
      severity: 'moderate',
      title: 'Not high enough',
      url: 'u',
      findings: [],
    },
    3: {
      id: 3,
      github_advisory_id: 'GHSA-gggg-hhhh-jjjj',
      module_name: 'next',
      severity: 'critical',
      title: 'RCE',
      url: 'u',
      findings: [{ paths: ['packages__headless>next'] }],
    },
  },
}

test('findingsFromAudit keeps high and critical, most severe first, with unique paths', () => {
  const findings = findingsFromAudit(audit, 'high')
  assert.deepEqual(
    findings.map((f) => [f.id, f.severity]),
    [
      ['GHSA-gggg-hhhh-jjjj', 'critical'],
      ['GHSA-aaaa-bbbb-cccc', 'high'],
    ]
  )
  assert.deepEqual(findings[1].paths, ['packages__cli>left-pad', 'packages__sync>left-pad'])
  assert.equal(findingsFromAudit(audit, 'moderate').length, 3)
  assert.equal(findingsFromAudit({}, 'high').length, 0)
  assert.throws(() => findingsFromAudit(audit, 'severe'), /unknown severity/)
})

test('parseAllowlist requires a GHSA id, a reason and a YYYY-MM-DD expiry', () => {
  const { entries, errors } = parseAllowlist({
    advisories: [
      { id: 'GHSA-aaaa-bbbb-cccc', reason: 'dev server only', expires: '2027-01-31' },
      { id: 'CVE-2026-1', reason: 'x', expires: '2027-01-31' },
      { id: 'GHSA-cccc-dddd-ffff', reason: ' ', expires: '2027-01-31' },
      { id: 'GHSA-gggg-hhhh-jjjj', reason: 'x', expires: '31/01/2027' },
      { id: 'GHSA-aaaa-bbbb-cccc', reason: 'again', expires: '2027-01-31' },
    ],
  })
  assert.deepEqual(entries, [
    { id: 'GHSA-aaaa-bbbb-cccc', reason: 'dev server only', expires: '2027-01-31' },
  ])
  assert.equal(errors.length, 4)
  assert.match(errors[0], /advisories\[1\].*GHSA id/)
  assert.match(errors[1], /"reason" is required/)
  assert.match(errors[2], /"expires"/)
  assert.match(errors[3], /more than once/)
  assert.match(parseAllowlist({}).errors[0], /"advisories" array/)
})

test('applyAllowlist accepts live entries through their expiry day and reports the rest', () => {
  const findings = findingsFromAudit(audit, 'high')
  const entries = [
    { id: 'GHSA-aaaa-bbbb-cccc', reason: 'not reachable', expires: '2027-01-31' },
    { id: 'GHSA-gggg-hhhh-jjjj', reason: 'old', expires: '2026-12-01' },
    { id: 'GHSA-mmmm-pppp-qqqq', reason: 'fixed already', expires: '2027-06-01' },
  ]

  const onExpiryDay = applyAllowlist(findings, entries, new Date('2027-01-31T23:00:00Z'))
  assert.deepEqual(
    onExpiryDay.accepted.map((f) => f.id),
    ['GHSA-aaaa-bbbb-cccc']
  )
  assert.deepEqual(
    onExpiryDay.blocking.map((f) => f.id),
    ['GHSA-gggg-hhhh-jjjj']
  )
  assert.deepEqual(
    onExpiryDay.expired.map((e) => e.id),
    ['GHSA-gggg-hhhh-jjjj']
  )
  assert.deepEqual(
    onExpiryDay.unused.map((e) => e.id),
    ['GHSA-mmmm-pppp-qqqq']
  )

  const dayAfter = applyAllowlist(findings, entries, new Date('2027-02-01T00:00:00Z'))
  assert.equal(dayAfter.accepted.length, 0)
  assert.equal(dayAfter.blocking.length, 2)
})

test('renderSummary lists blocking, accepted and expired entries and escapes table cells', () => {
  const findings = findingsFromAudit(audit, 'high')
  const result = applyAllowlist(
    findings,
    [{ id: 'GHSA-gggg-hhhh-jjjj', reason: 'headless demo only', expires: '2099-01-01' }],
    new Date('2026-12-16T00:00:00Z')
  )
  const md = renderSummary({ level: 'high', ...result })
  assert.match(md, /\*\*1 unaccepted advisory\*\*/)
  assert.match(md, /Pads \\\| too much/)
  assert.match(md, /packages__cli>left-pad \(\+1 more\)/)
  assert.match(md, /GHSA-gggg-hhhh-jjjj \(next, critical\), until 2099-01-01: headless demo only/)

  const clean = renderSummary({
    level: 'high',
    blocking: [],
    accepted: [],
    expired: [],
    unused: [],
  })
  assert.match(clean, /No unaccepted high or critical advisories/)
})

test('the committed allowlist is valid', () => {
  const data = JSON.parse(readFileSync(path.join(root, 'audit-allowlist.json'), 'utf8'))
  assert.deepEqual(parseAllowlist(data).errors, [])
})
