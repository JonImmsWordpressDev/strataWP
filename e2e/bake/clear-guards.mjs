// Runs the clear script against the real site with candidates that went stale after the check:
// a template whose modified time differs from the one the check read, and a part whose content
// hash differs. The PHP must refuse both and leave the site alone.
// Run from the theme directory: node ../../e2e/bake/clear-guards.mjs <environment> <theme slug>
import assert from 'node:assert/strict'
import {
  loadBakeEnvironment,
  readSite,
  runClear,
  sha256,
} from '../../packages/cli/dist/bake/index.js'

const [environment, slug] = process.argv.slice(2)
if (!environment || !slug) {
  console.error('Usage: node clear-guards.mjs <environment> <theme slug>')
  process.exit(2)
}

const env = await loadBakeEnvironment(process.cwd(), environment)
const snapshot = await readSite(env, slug)
const find = (type, name) => {
  const matches = snapshot.templates.filter((t) => t.type === type && t.slug === name)
  assert.equal(matches.length, 1, `${type} ${name} is on the site for ${slug}`)
  return matches[0]
}

const index = find('wp_template', 'index')
const header = find('wp_template_part', 'header')
const result = await runClear(env, slug, [
  {
    key: 'template:index',
    type: 'wp_template',
    slug: 'index',
    modifiedGmt: '2000-01-01T00:00:00Z',
    contentHash: sha256(index.content),
    title: 'Index',
  },
  {
    key: 'part:header',
    type: 'wp_template_part',
    slug: 'header',
    modifiedGmt: header.modifiedGmt,
    contentHash: sha256('not the content the check read'),
    title: 'Header',
  },
])

assert.deepEqual(result.cleared, [], 'a stale candidate is never cleared')
assert.deepEqual(
  result.failed.map((f) => [f.key, f.reason]).sort(),
  [
    ['part:header', 'edited on the site since the check'],
    ['template:index', 'edited on the site since the check'],
  ],
  'both stale candidates are refused with the edited-since-the-check reason'
)
console.log('clear guard assertions passed')
