// Checks `stratawp bake:clear` against a real WordPress site, one stage at a time.
// Usage: node assert-clear.mjs <stage> name=path ...
// Stages: edited, unchanged, file-changed, clear1, restored, refreshed, clear2, final. Each stage names the files
// it reads: post dumps (dump-posts.php output), `bake:plan --json` output, bake and clear logs,
// copies of .stratawp-bake.json and `wp post list --post_status=trash --field=ID` output.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const [stage, ...rest] = process.argv.slice(2)
const files = Object.fromEntries(
  rest.map((arg) => {
    const at = arg.indexOf('=')
    return [arg.slice(0, at), arg.slice(at + 1)]
  })
)
const file = (name) => {
  assert.ok(files[name], `${stage}: the ${name}= argument is missing`)
  return files[name]
}

const RESET = '{"version":3,"isGlobalStylesUserThemeJSON":true}'
const THEME = 'basic-theme'
// The synced pattern the seed adds and the landing template uses.
const PATTERN = JSON.parse(fs.readFileSync(new URL('./seed-content.json', import.meta.url), 'utf8'))
  .pattern.slug
const PATTERN_KEY = `pattern:${PATTERN}`

const readText = (name) => fs.readFileSync(file(name), 'utf8')
const readJson = (name) => JSON.parse(readText(name))
// wp-env prints its own progress lines around the PHP output, so the dump sits between markers.
const posts = (name) => {
  const text = readText(name)
  const start = text.indexOf('<<<STRATAWP-POSTS>>>')
  const end = text.indexOf('<<<END-STRATAWP-POSTS>>>')
  assert.ok(start !== -1 && end > start, `${file(name)} holds a post dump`)
  return JSON.parse(text.slice(start + '<<<STRATAWP-POSTS>>>'.length, end))
}
// Colour codes (ESC [ … m) from the CLI's output. Built from the code point so no control
// character sits in a regex literal.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')
const lines = (name) => readText(name).replace(ANSI, '').split(/\r?\n/)
const ids = (name) =>
  readText(name)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^\d+$/.test(line))
    .map(Number)
    .sort((a, b) => a - b)

const one = (rows, type, name, theme) => {
  const found = rows.filter(
    (row) =>
      row.type === type && row.name === name && (theme === undefined || row.themes.includes(theme))
  )
  assert.equal(found.length, 1, `exactly one ${type} ${name} (${theme ?? 'any theme'})`)
  return found[0]
}

/** The rows of `after` against `before`: identical unless an id has a rule in `rules`. */
function compare(before, after, rules, label) {
  const beforeById = new Map(before.map((row) => [row.id, row]))
  const afterById = new Map(after.map((row) => [row.id, row]))
  for (const [id, row] of beforeById) {
    const now = afterById.get(id)
    assert.ok(now, `${label}: post ${id} (${row.type} ${row.name}) is gone`)
    if (rules.has(id)) rules.get(id)(row, now)
    else assert.deepEqual(now, row, `${label}: post ${id} (${row.type} ${row.name}) changed`)
  }
  for (const id of afterById.keys()) {
    assert.ok(beforeById.has(id), `${label}: post ${id} is new`)
  }
}

const trashed = (before, now, label) => {
  assert.equal(now.status, 'trash', `${label} is in the trash`)
  assert.equal(now.type, before.type, `${label} keeps its type`)
  assert.deepEqual(now.themes, before.themes, `${label} keeps its theme`)
  assert.equal(now.contentMd5, before.contentMd5, `${label} keeps its content`)
}

const reset = (before, now) => {
  assert.equal(now.status, 'publish', 'Global Styles stays published')
  assert.equal(now.content, RESET, 'Global Styles holds the empty user record')
  assert.deepEqual(now.themes, before.themes, 'Global Styles keeps its theme')
}

const restoreLine = (log, key) => {
  const matches = log
    .map((line) =>
      new RegExp(
        `^trashed ${key} \\(post (\\d+)\\) — restore with: wp eval 'wp_untrash_post\\( (\\d+) \\); wp_publish_post\\( (\\d+) \\);'$`
      ).exec(line)
    )
    .filter(Boolean)
  assert.equal(matches.length, 1, `the log has one restore line for ${key}`)
  const [, id, a, b] = matches[0]
  assert.ok(id === a && a === b, `the restore command for ${key} names post ${id} throughout`)
  return Number(id)
}

const notLine = (log, prefix, message) =>
  assert.ok(!log.some((line) => line.startsWith(prefix)), message)

const manifestKeys = (manifest) => {
  const envs = Object.values(manifest.environments)
  assert.equal(envs.length, 1, 'the manifest has one environment')
  return envs[0]
}
const pendingKeys = (manifest) =>
  manifestKeys(manifest)
    .pendingClear.map((entry) => entry.key)
    .sort()

const baked = () => posts('baked')
const edited = () => posts('edited')

if (stage === 'edited') {
  // The site after the bake and the edits: only the menu, `index` and two other-theme records differ.
  const before = baked()
  const after = edited()
  const menu = one(before, 'wp_navigation', 'bake-test-menu')
  const index = one(before, 'wp_template', 'index', THEME)
  const changed = (row, now) => {
    assert.equal(now.status, 'publish', `${row.name} stays published`)
    assert.notEqual(now.contentMd5, row.contentMd5, `${row.name} content was edited`)
    assert.deepEqual(
      { ...now, contentMd5: '', modified: '' },
      { ...row, contentMd5: '', modified: '' }
    )
  }
  const known = new Set(before.map((row) => row.id))
  for (const row of after.filter((r) => !known.has(r.id))) {
    assert.equal(row.status, 'publish', `new ${row.type} ${row.name} is published`)
    assert.deepEqual(
      row.themes,
      ['other-theme'],
      `new ${row.type} ${row.name} belongs to other-theme`
    )
  }
  assert.deepEqual(
    after
      .filter((r) => !known.has(r.id))
      .map((r) => `${r.type}:${r.name}`)
      .sort(),
    ['wp_template:landing', 'wp_template_part:header'],
    'the other-theme records share a slug with ones the clear will trash'
  )
  const added = new Set(after.filter((r) => !known.has(r.id)).map((r) => r.id))
  compare(
    before,
    after.filter((r) => !added.has(r.id)),
    new Map([
      [menu.id, changed],
      [index.id, changed],
    ]),
    'after the edits'
  )

  const plan = readJson('plan')
  const item = (key) => plan.items.find((candidate) => candidate.key === key)
  const header = item('part:header')
  assert.equal(header.classification.status, 'bake', 'part:header status')
  assert.deepEqual(header.refreshMenus, [menu.id], 'part:header refreshMenus names the edited menu')
  assert.ok(
    header.classification.reason.includes('was edited after it was inlined'),
    'part:header reason'
  )
  assert.equal(item('template:index').classification.status, 'bake', 'template:index status')
  assert.equal(
    item('template:index').classification.reason,
    'database changed since last bake',
    'template:index reason'
  )
  for (const key of ['template:landing', 'part:sidebar', PATTERN_KEY, 'styles']) {
    assert.equal(item(key).classification.status, 'in-step', `${key} is in step`)
  }
  assert.equal(plan.driftCount, 2, 'driftCount counts the header refresh and the edited index')
  assert.deepEqual(plan.openMenus, [], 'the edited menu is covered by the header refresh')
  console.log('edited-site assertions passed')
} else if (stage === 'unchanged') {
  // A dry run, or a clear run with stale candidates, wrote nothing.
  assert.deepEqual(posts('after'), posts('before'), 'the site posts changed')
  if (files.manifestBefore) {
    assert.equal(readText('manifestAfter'), readText('manifestBefore'), 'the manifest changed')
  }
  if (files.log) {
    const log = lines('log')
    const menu = one(edited(), 'wp_navigation', 'bake-test-menu')
    assert.ok(log.includes('Ready to clear on ci:'), 'dry run lists what is ready')
    for (const line of [
      '  template:landing (move to the trash)',
      '  part:sidebar (move to the trash)',
      `  ${PATTERN_KEY} (move to the trash)`,
      '  styles (reset Global Styles)',
      'Skipped:',
      `  part:header: menu ${menu.id} was edited after it was inlined; run stratawp bake to refresh it first`,
      '  template:index: edited on the site since the bake',
      'Dry run: nothing was cleared.',
    ]) {
      assert.ok(log.includes(line), `dry-run output has the line "${line}"`)
    }
    notLine(log, 'trashed ', 'a dry run trashed nothing')
    notLine(log, 'reset ', 'a dry run reset nothing')
  }
  console.log('unchanged-site assertions passed')
} else if (stage === 'file-changed') {
  // A dry run with parts/sidebar.html edited after the bake: the sidebar is skipped, not ready,
  // and nothing on the site or in the manifest changed.
  assert.deepEqual(posts('after'), posts('before'), 'the site posts changed')
  assert.equal(readText('manifestAfter'), readText('manifestBefore'), 'the manifest changed')
  const log = lines('log')
  for (const line of [
    '  template:landing (move to the trash)',
    'Skipped:',
    '  part:sidebar: the theme file changed since the bake; run stratawp bake again before clearing',
    'Dry run: nothing was cleared.',
  ]) {
    assert.ok(log.includes(line), `dry-run output has the line "${line}"`)
  }
  assert.ok(
    !log.includes('  part:sidebar (move to the trash)'),
    'the edited sidebar is not ready to clear'
  )
  console.log('file-changed assertions passed')
} else if (stage === 'clear1') {
  const before = edited()
  const after = posts('after')
  const log = lines('log')
  const menu = one(before, 'wp_navigation', 'bake-test-menu')
  const landing = one(before, 'wp_template', 'landing', THEME)
  const sidebar = one(before, 'wp_template_part', 'sidebar', THEME)
  const pattern = one(before, 'wp_block', PATTERN)
  const styles = before.find((row) => row.type === 'wp_global_styles' && row.themes.includes(THEME))
  assert.ok(styles, 'the site has a Global Styles record for the theme')

  for (const line of [
    'Ready to clear on ci:',
    '  template:landing (move to the trash)',
    '  part:sidebar (move to the trash)',
    `  ${PATTERN_KEY} (move to the trash)`,
    '  styles (reset Global Styles)',
    'Skipped:',
    `  part:header: menu ${menu.id} was edited after it was inlined; run stratawp bake to refresh it first`,
    '  template:index: edited on the site since the bake',
    'Commit .stratawp-bake.json.',
    `reset Global Styles (post ${styles.id})`,
  ]) {
    assert.ok(log.includes(line), `clear output has the line "${line}"`)
  }
  notLine(log, 'failed ', 'nothing failed')
  assert.equal(restoreLine(log, 'template:landing'), landing.id, 'the printed landing id')
  assert.equal(restoreLine(log, 'part:sidebar'), sidebar.id, 'the printed sidebar id')
  // The synced pattern goes after the landing template that used it, so nothing breaks.
  assert.equal(restoreLine(log, PATTERN_KEY), pattern.id, 'the printed pattern id')
  const at = (prefix) => log.findIndex((line) => line.startsWith(prefix))
  assert.ok(
    at(`trashed ${PATTERN_KEY} `) > at('trashed template:landing '),
    'the pattern was trashed after the template that used it'
  )

  // The trash holds exactly the two printed posts.
  assert.deepEqual(
    ids('trash'),
    [landing.id, sidebar.id].sort((a, b) => a - b),
    'trash ids'
  )
  compare(
    before,
    after,
    new Map([
      [landing.id, (b, n) => trashed(b, n, 'template:landing')],
      [sidebar.id, (b, n) => trashed(b, n, 'part:sidebar')],
      [pattern.id, (b, n) => trashed(b, n, PATTERN_KEY)],
      [styles.id, reset],
    ]),
    'after the first clear'
  )
  // The record Global Styles resets to is the one the seed wrote, nothing else.
  assert.notEqual(styles.content, RESET, 'Global Styles held content before the clear')

  const m0 = manifestKeys(JSON.parse(readText('manifestBefore')))
  const m1 = manifestKeys(JSON.parse(readText('manifestAfter')))
  assert.deepEqual(
    pendingKeys(JSON.parse(readText('manifestAfter'))),
    ['part:header', 'template:index'],
    'the skipped keys stay in pendingClear'
  )
  for (const entry of m1.pendingClear) {
    assert.deepEqual(
      entry,
      m0.pendingClear.find((e) => e.key === entry.key),
      `${entry.key} entry`
    )
  }
  assert.deepEqual(m1.items, m0.items, 'manifest items are untouched')
  assert.deepEqual(m1.menus, m0.menus, 'manifest menus are untouched')
  assert.deepEqual(m1.openFlags, m0.openFlags, 'manifest open flags are untouched')
  console.log('first clear assertions passed')
} else if (stage === 'restored') {
  // The restored template is back in the plan with its database copy.
  const plan = readJson('plan')
  const landing = plan.items.find((candidate) => candidate.key === 'template:landing')
  assert.ok(landing, 'template:landing is in the plan again')
  assert.equal(landing.classification.status, 'in-step', 'the restored template matches its file')
  console.log('restored assertions passed')
} else if (stage === 'refreshed') {
  const header = readText('header')
  assert.ok(header.includes('Bake Refresh Link'), 'parts/header.html has the new link label')
  assert.ok(header.includes('https://example.com/refresh/'), 'parts/header.html has the new link')
  assert.ok(header.includes('https://example.com/'), 'parts/header.html keeps the old link')
  assert.ok(!header.includes('"ref":'), 'parts/header.html has no "ref":')
  const log = lines('log')
  assert.ok(
    log.includes(
      'Baked 1, cleared 0 (queued for the next deploy), skipped 0, refused 0, unresolved 0.'
    ),
    'the refresh baked only the header'
  )
  const before = JSON.parse(readText('manifestBefore'))
  const after = JSON.parse(readText('manifestAfter'))
  assert.deepEqual(
    pendingKeys(after),
    ['part:header', 'template:index'],
    'pendingClear after the refresh'
  )
  const menu = one(edited(), 'wp_navigation', 'bake-test-menu')
  const a = manifestKeys(after)
  const b = manifestKeys(before)
  assert.notEqual(
    a.menus[String(menu.id)].hash,
    b.menus[String(menu.id)].hash,
    'the menu hash moved'
  )
  assert.deepEqual(a.menus[String(menu.id)].inlinedInto, ['parts/header.html'], 'menu inlinedInto')
  assert.deepEqual(
    a.pendingClear.find((e) => e.key === 'template:index'),
    b.pendingClear.find((e) => e.key === 'template:index'),
    'the skipped index keeps its queued entry'
  )
  assert.deepEqual(a.items['template:index'], b.items['template:index'], 'index manifest item')
  console.log('refresh assertions passed')
} else if (stage === 'clear2') {
  const before = posts('before')
  const after = posts('after')
  const log = lines('log')
  const header = one(edited(), 'wp_template_part', 'header', THEME)
  const landing = one(edited(), 'wp_template', 'landing', THEME)
  for (const line of [
    'Ready to clear on ci:',
    '  part:header (move to the trash)',
    'Skipped:',
    '  template:index: edited on the site since the bake',
    'Commit .stratawp-bake.json.',
  ]) {
    assert.ok(log.includes(line), `second clear output has the line "${line}"`)
  }
  notLine(log, 'failed ', 'nothing failed')
  assert.equal(restoreLine(log, 'part:header'), header.id, 'the printed header id')
  assert.equal(
    log.filter((line) => line.startsWith('  ') && line.includes('(move to the trash)')).length,
    1,
    'only the header was ready'
  )
  assert.deepEqual(
    ids('trash'),
    [...ids('trashBefore'), header.id].sort((a, b) => a - b),
    'the trash gained exactly the header'
  )
  compare(
    before,
    after,
    new Map([
      // The restored landing template was untrashed and trashed again on purpose, so only its
      // modified time moved; it must be back in the trash with its content unchanged.
      [landing.id, (b, n) => trashed(b, n, 'template:landing')],
      [header.id, (b, n) => trashed(b, n, 'part:header')],
    ]),
    'after the second clear'
  )
  assert.deepEqual(
    pendingKeys(JSON.parse(readText('manifestAfter'))),
    ['template:index'],
    'pendingClear'
  )
  console.log('second clear assertions passed')
} else if (stage === 'final') {
  const b = baked()
  const e = edited()
  const f = posts('final')
  const landing = one(b, 'wp_template', 'landing', THEME)
  const sidebar = one(b, 'wp_template_part', 'sidebar', THEME)
  const header = one(b, 'wp_template_part', 'header', THEME)
  const pattern = one(b, 'wp_block', PATTERN)
  const index = one(f, 'wp_template', 'index', THEME)
  const styles = e.find((row) => row.type === 'wp_global_styles' && row.themes.includes(THEME))

  // Everything else is as it was before the clears. The restored landing template is only
  // required to be back in the trash, because it was untrashed and trashed again on purpose.
  compare(
    e,
    f,
    new Map([
      [landing.id, (before, now) => assert.equal(now.status, 'trash', 'landing is trashed again')],
      [sidebar.id, (before, now) => trashed(before, now, 'part:sidebar')],
      [header.id, (before, now) => trashed(before, now, 'part:header')],
      [pattern.id, (before, now) => trashed(before, now, PATTERN_KEY)],
      [styles.id, reset],
    ]),
    'at the end'
  )
  assert.deepEqual(
    ids('trash'),
    [landing.id, sidebar.id, header.id].sort((x, y) => x - y),
    'the trash holds the cleared template and parts'
  )
  // The edited `index` was never cleared; the other theme's records are published and untouched.
  const editedIndex = one(e, 'wp_template', 'index', THEME)
  assert.equal(index.status, 'publish', 'index is still published')
  assert.equal(index.contentMd5, editedIndex.contentMd5, 'index keeps its edited content')
  assert.notEqual(index.contentMd5, one(b, 'wp_template', 'index', THEME).contentMd5)
  for (const [type, name] of [
    ['wp_template', 'landing'],
    ['wp_template_part', 'header'],
  ]) {
    const was = one(e, type, name, 'other-theme')
    const now = one(f, type, name, 'other-theme')
    assert.equal(now.status, 'publish', `other-theme ${name} is still published`)
    assert.deepEqual(now, was, `other-theme ${name} is untouched`)
  }

  const plan = readJson('plan')
  assert.deepEqual(
    plan.items.map((i) => i.key),
    ['template:index'],
    'the plan has no item for a cleared key'
  )
  assert.equal(plan.items[0].classification.status, 'bake', 'index is still waiting to be baked')
  assert.equal(plan.driftCount, 1, 'driftCount counts only the skipped index')
  assert.deepEqual(plan.openMenus, [], 'no open menu')
  assert.ok(plan.openFlags.length > 0, 'the sidebar flag is still open')
  for (const flag of plan.openFlags) {
    assert.equal(flag.key, 'part:sidebar', 'the open flag belongs to the sidebar')
    assert.equal(flag.kind, 'uploads-url', 'the open flag is the uploads URL')
    assert.equal(flag.file, 'parts/sidebar.html', 'the open flag names the theme file')
  }
  const manifest = JSON.parse(readText('manifest'))
  const env = manifestKeys(manifest)
  assert.deepEqual(pendingKeys(manifest), ['template:index'], 'only the skipped index is queued')
  assert.ok(
    env.openFlags.some((flag) => flag.key === 'part:sidebar' && flag.kind === 'uploads-url'),
    'the manifest keeps the sidebar flag'
  )
  console.log('final clear assertions passed')
} else {
  console.error(`Unknown stage "${stage}"`)
  process.exit(2)
}
