// Checks the theme files, manifest and second plan after `stratawp bake` ran on
// the seeded site. Usage:
//   node assert-bake.mjs <theme-dir> plan2.json seeded.txt baked.txt
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const [themeDir, planFile, seededFile, bakedFile] = process.argv.slice(2)
if (!themeDir || !planFile || !seededFile || !bakedFile) {
  console.error('Usage: node assert-bake.mjs theme-dir plan2.json seeded.txt baked.txt')
  process.exit(2)
}

const readText = (file) => fs.readFileSync(file, 'utf8')
const themeFile = (...parts) => path.join(themeDir, ...parts)

// Bake never writes to the site: the Site Editor post fingerprint is unchanged.
// An empty or malformed file means the fingerprint step failed.
const fingerprint = (file) => readText(file).trim()
for (const file of [seededFile, bakedFile]) {
  assert.match(fingerprint(file), /^[0-9a-f]{64}$/, `${file} holds a sha256 fingerprint`)
}
assert.equal(
  fingerprint(bakedFile),
  fingerprint(seededFile),
  'bake wrote to the site (post fingerprints differ)'
)

// The seeded content comes from the same fixture seed.php reads. {HOME} is the
// site's home URL in the database copy; made portable, the links are root-relative.
const seeded = JSON.parse(readText(path.join(import.meta.dirname, 'seed-content.json')))
const portable = (content) => content.replaceAll('{HOME}', '')

// templates/index.html is exactly the seeded database copy, made portable.
const index = readText(themeFile('templates', 'index.html'))
assert.equal(index.trimEnd(), portable(seeded.index).trimEnd(), 'templates/index.html content')

// templates/landing.html is exactly the seeded copy, made portable, and registered in theme.json.
const landing = readText(themeFile('templates', 'landing.html'))
assert.equal(
  landing.trimEnd(),
  portable(seeded.landing).trimEnd(),
  'templates/landing.html content'
)
assert.ok(landing.includes('href="/about/"'), 'landing link is root-relative')
const themeJson = JSON.parse(readText(themeFile('theme.json')))
assert.ok(
  Array.isArray(themeJson.customTemplates) &&
    themeJson.customTemplates.some((entry) => entry.name === 'landing'),
  'theme.json customTemplates has landing'
)

// parts/header.html has the menu links inline and no reference to the menu post.
const header = readText(themeFile('parts', 'header.html'))
assert.ok(header.includes('https://example.com/'), 'parts/header.html has the menu link inline')
assert.ok(
  header.includes('<!-- wp:navigation-link'),
  'parts/header.html has the navigation-link block'
)
assert.ok(!header.includes('"ref":'), 'parts/header.html has no "ref":')
assert.ok(
  !header.includes('"id":'),
  'parts/header.html has no "id": (the seeded menu item id is dropped)'
)

// No baked file keeps the local site's address.
for (const [name, content] of Object.entries({ index, landing, header })) {
  assert.ok(!content.includes('localhost:8888'), `${name} has no localhost:8888`)
}

// The manifest records the three baked items and queues their copies for clearing.
const manifest = JSON.parse(readText(themeFile('.stratawp-bake.json')))
assert.equal(manifest.version, 1, 'manifest version')
const envs = Object.values(manifest.environments)
assert.equal(envs.length, 1, 'manifest has one environment')
const env = envs[0]
const keys = ['template:index', 'template:landing', 'part:header']
for (const key of keys) {
  assert.ok(env.items[key], `manifest has an entry for ${key}`)
  assert.ok(
    env.pendingClear.some((entry) => entry.key === key),
    `pendingClear lists ${key}`
  )
}

// A second plan reports every template and part in step; only styles remains
// (Global Styles are a later bake phase).
const plan = JSON.parse(readText(planFile))
const files = plan.items.filter((item) => item.kind === 'template' || item.kind === 'part')
assert.ok(files.length >= keys.length, 'plan2 lists the templates and parts')
for (const item of files) {
  assert.equal(item.classification.status, 'in-step', `${item.key} is in step in plan2`)
}
assert.equal(plan.driftCount, 1, 'plan2 driftCount (only styles)')
const styles = plan.items.find((item) => item.kind === 'styles')
assert.ok(styles && styles.classification.status !== 'in-step', 'styles is the one drifted item')

console.log('bake assertions passed')
