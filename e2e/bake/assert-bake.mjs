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

// templates/landing.html is exactly the seeded copy, made portable, with the synced pattern ref
// turned into a wp:pattern block, and registered in theme.json.
const patternSlug = `${seeded.pattern.namespace}/${seeded.pattern.slug}`
const landing = readText(themeFile('templates', 'landing.html'))
assert.equal(
  landing.trimEnd(),
  `${portable(seeded.landing)}\n<!-- wp:pattern {"slug":"${patternSlug}"} /-->`,
  'templates/landing.html content'
)
assert.ok(!landing.includes('wp:block'), 'landing has no wp:block ref left')

// patterns/<slug>.php holds the synced pattern under a header WordPress and theme review read.
const patternText = readText(themeFile('patterns', `${seeded.pattern.slug}.php`))
const bakedFrom = /^ \* Baked from: wp_block (\d+)$/m.exec(patternText)
assert.ok(bakedFrom, 'the pattern file names the wp_block it was baked from')
assert.equal(
  patternText,
  [
    '<?php',
    '/**',
    ` * Title: ${seeded.pattern.title}`,
    ` * Slug: ${patternSlug}`,
    ` * Baked from: wp_block ${bakedFrom[1]}`,
    ' */',
    '?>',
    seeded.pattern.content,
    '',
  ].join('\n'),
  'pattern file content'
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

// parts/sidebar.html is exactly the seeded copy. Its uploads URL is flagged, never rewritten.
const sidebar = readText(themeFile('parts', 'sidebar.html'))
assert.equal(sidebar.trimEnd(), portable(seeded.sidebar).trimEnd(), 'parts/sidebar.html content')

// No baked file keeps the local site's address.
for (const [name, content] of Object.entries({ index, landing, header, sidebar, patternText })) {
  assert.ok(!content.includes('localhost:8888'), `${name} has no localhost:8888`)
}

// The manifest records the baked items and queues their copies for clearing.
const manifest = JSON.parse(readText(themeFile('.stratawp-bake.json')))
assert.equal(manifest.version, 1, 'manifest version')
const envs = Object.values(manifest.environments)
assert.equal(envs.length, 1, 'manifest has one environment')
const env = envs[0]
const keys = [
  'template:index',
  'template:landing',
  'part:header',
  'part:sidebar',
  `pattern:${seeded.pattern.slug}`,
  'styles',
]
for (const key of keys) {
  assert.ok(env.items[key], `manifest has an entry for ${key}`)
  assert.ok(
    env.pendingClear.some((entry) => entry.key === key),
    `pendingClear lists ${key}`
  )
}

// The uploads URL in the sidebar is an open flag the manifest keeps, also after its copy is cleared.
assert.ok(
  env.openFlags.some((flag) => flag.key === 'part:sidebar' && flag.kind === 'uploads-url'),
  'the manifest has an open uploads-url flag for part:sidebar'
)

// Global Styles: the changed theme palette colour in place, the custom colour, and the font.
const palette = themeJson.settings?.color?.palette
assert.ok(Array.isArray(palette), 'theme.json has a flat settings.color.palette')
const changed = palette.find((entry) => entry.slug === seeded.paletteChange.slug)
assert.ok(changed, `theme.json palette still has ${seeded.paletteChange.slug}`)
assert.equal(changed.color, seeded.paletteChange.color, 'the changed palette colour is baked')
assert.ok(palette.length > 2, 'the theme palette was not wiped')
const custom = palette.find((entry) => entry.slug === seeded.customColor.slug)
assert.ok(custom, 'theme.json palette has the custom colour')
assert.equal(custom.color, seeded.customColor.color, 'the custom colour value')
assert.equal(
  themeJson.styles?.typography?.fontFamily,
  `var:preset|font-family|${seeded.font.slug}`,
  'styles.typography.fontFamily is baked'
)

const fontFamilies = themeJson.settings?.typography?.fontFamilies
const familyList = Array.isArray(fontFamilies) ? fontFamilies : (fontFamilies?.theme ?? [])
const family = familyList.find((entry) => entry.slug === seeded.font.slug)
assert.ok(family, 'theme.json has the baked font family')
assert.equal(family.fontFace?.length, 1, 'the baked family has one face')
assert.deepEqual(
  family.fontFace[0].src,
  [`file:./assets/fonts/${seeded.font.file}`],
  'the face src is the baked theme file'
)

// The font file is byte-identical to the seeded bytes.
const fontBytes = fs.readFileSync(themeFile('assets', 'fonts', seeded.font.file))
assert.ok(
  fontBytes.equals(Buffer.from(seeded.font.base64, 'base64')),
  'assets/fonts file is byte-identical to the seeded font'
)

// No remote address and no font source outside the theme's font folder.
const themeJsonText = readText(themeFile('theme.json'))
assert.ok(!themeJsonText.includes('localhost:8888'), 'theme.json has no localhost:8888')
const fontSrcs = []
;(function collect(node) {
  if (Array.isArray(node)) return node.forEach(collect)
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'fontFace' && Array.isArray(value)) {
        for (const face of value) fontSrcs.push(...[].concat(face.src ?? []))
      } else collect(value)
    }
  }
})(themeJson)
for (const src of fontSrcs) {
  assert.ok(src.startsWith('file:./assets/fonts/'), `fontFace src ${src} is a theme font file`)
}

// A second plan reports every item in step, styles included, and no font left to copy.
const plan = JSON.parse(readText(planFile))
const files = plan.items.filter((item) => item.kind !== 'styles')
assert.ok(files.length >= keys.length - 1, 'plan2 lists the templates, parts and the pattern')
for (const item of files) {
  assert.equal(item.classification.status, 'in-step', `${item.key} is in step in plan2`)
}
assert.equal(plan.driftCount, 0, 'plan2 driftCount')
for (const item of plan.items) {
  assert.equal(item.classification.status, 'in-step', `${item.key} is in step in plan2`)
}
assert.ok(
  plan.items.some((item) => item.kind === 'styles'),
  'plan2 lists styles'
)
assert.deepEqual(plan.fonts.needed, [], 'plan2 has no font left to copy')

console.log('bake assertions passed')
