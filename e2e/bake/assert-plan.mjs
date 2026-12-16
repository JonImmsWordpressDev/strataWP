// Checks the plan that `stratawp bake:plan --json` printed against the data
// seed.php creates. Usage: node assert-plan.mjs plan.json seeded.txt after.txt
// Set EXPECT_WP_PREFIX (for example "6.7") to also check the WordPress version.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const [planFile, seededFile, afterFile] = process.argv.slice(2)
if (!planFile || !seededFile || !afterFile) {
  console.error('Usage: node assert-plan.mjs plan.json seeded.txt after.txt')
  process.exit(2)
}

const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'))
const item = (key) => plan.items.find((candidate) => candidate.key === key)

assert.equal(plan.driftCount, 6, 'driftCount')

const index = item('template:index')
assert.ok(index, 'template:index is in the plan')
assert.notEqual(index.classification.status, 'in-step', 'template:index drifted')

const landing = item('template:landing')
assert.ok(landing, 'template:landing is in the plan')
assert.equal(landing.classification.status, 'bake', 'template:landing status')
assert.equal(landing.classification.suggested, true, 'template:landing suggested')
assert.equal(landing.classification.reason, 'new in the Site Editor', 'template:landing reason')

assert.ok(
  landing.references.some((reference) => reference.kind === 'synced-pattern'),
  'template:landing uses the synced pattern by ref'
)

// The synced pattern is new to the theme: bake it into patterns/<slug>.php.
const shared = JSON.parse(
  fs.readFileSync(path.join(import.meta.dirname, 'seed-content.json'), 'utf8')
)
const pattern = item(`pattern:${shared.pattern.slug}`)
assert.ok(pattern, 'the synced pattern is in the plan')
assert.equal(pattern.kind, 'pattern', 'pattern kind')
assert.equal(pattern.file, `patterns/${shared.pattern.slug}.php`, 'pattern file')
assert.equal(pattern.classification.status, 'bake', 'pattern status')
assert.equal(pattern.classification.reason, 'new in the Site Editor', 'pattern reason')
assert.deepEqual(plan.notBaked, [], 'every synced pattern can be baked')
assert.deepEqual(
  plan.patterns.map((p) => [p.key, p.slug]),
  [[`pattern:${shared.pattern.slug}`, `${shared.pattern.namespace}/${shared.pattern.slug}`]],
  'the pattern slug uses the theme text domain'
)

const header = item('part:header')
assert.ok(header, 'part:header is in the plan')
assert.ok(
  header.references.some((reference) => reference.kind === 'menu'),
  'part:header has a menu reference'
)

const sidebar = item('part:sidebar')
assert.ok(sidebar, 'part:sidebar is in the plan')
assert.equal(sidebar.classification.status, 'bake', 'part:sidebar status')
assert.equal(sidebar.classification.reason, 'new in the Site Editor', 'part:sidebar reason')
assert.ok(
  sidebar.references.some((reference) => reference.kind === 'uploads-url'),
  'part:sidebar has an uploads-url reference'
)

const styles = plan.items.find((candidate) => candidate.kind === 'styles')
assert.ok(styles, 'styles is in the plan')
assert.notEqual(styles.classification.status, 'in-step', 'styles drifted')

// The seeded record is titled "Custom Styles", so no style variation is named.
assert.equal(plan.styleVariation, null, 'styleVariation is null for the default record')

// The seeded Library font is used by the record's typography, so a bake would copy its file.
const seededFont = shared.font
assert.deepEqual(
  plan.fonts.needed,
  [`assets/fonts/${seededFont.file}`],
  'fonts.needed lists the seeded font file'
)

const prefix = process.env.EXPECT_WP_PREFIX
if (prefix) {
  assert.ok(
    String(plan.site.wpVersion).startsWith(prefix),
    `site.wpVersion ${plan.site.wpVersion} starts with ${prefix}`
  )
}

// Each file holds the sha256 of the Site Editor posts (ID, modified date,
// status) taken after seeding and after the plan. An empty or malformed file
// means the fingerprint step failed, so it must not pass as "unchanged".
const read = (file) => fs.readFileSync(file, 'utf8').trim()
for (const file of [seededFile, afterFile]) {
  assert.match(read(file), /^[0-9a-f]{64}$/, `${file} holds a sha256 fingerprint`)
}
assert.equal(
  read(afterFile),
  read(seededFile),
  'bake:plan wrote nothing (post fingerprints differ)'
)

console.log('bake plan assertions passed')
