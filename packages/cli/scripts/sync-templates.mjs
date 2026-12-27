/**
 * Generate the bundled theme templates from the example themes (#136, #204).
 *
 * packages/cli/templates/{basic,advanced,store}-theme are copies of
 * examples/*-theme: every file the example tracks in git is copied, except the
 * monorepo-only ones below, and a few files get the template transforms
 * (standalone tsconfig, no Composer path repository, the template's scripts).
 * Files only the template has (its AI protocol and pnpm settings) are kept;
 * anything else in a template that the example no longer has is removed.
 *
 * Runs on the cli package's `prepack`, and CI runs it and fails on a diff, so
 * edit the example, never the template.
 *
 * Usage: node scripts/sync-templates.mjs [--check]
 *   --check  change nothing; list what differs and exit 1 if anything does.
 */

import { execFileSync } from 'child_process'
import { existsSync } from 'fs'
import { mkdir, readFile, readdir, rm, rmdir, writeFile } from 'fs/promises'
import { dirname, join, relative, sep } from 'path'
import { fileURLToPath } from 'url'
import * as prettier from 'prettier'

const cliRoot = dirname(dirname(fileURLToPath(import.meta.url)))
const repoRoot = join(cliRoot, '..', '..')
const THEMES = ['basic-theme', 'advanced-theme', 'store-theme']

/** Example files that only make sense inside the monorepo. */
const EXAMPLE_ONLY = ['composer.lock', 'e2e/visual/__screenshots__/']

/** Template files the examples do not have; the sync leaves them alone. */
const TEMPLATE_ONLY = [
  '.ai/',
  '.aiignore',
  '.wp-env.json',
  'AGENTS.md',
  'scripts/',
  'pnpm-workspace.yaml',
]

/** Never part of the template source (build output, installs, the vendored core). */
const IGNORED_DIRS = new Set([
  'node_modules',
  'vendor',
  'dist',
  '.turbo',
  'playwright-report',
  'test-results',
])

const GITHUB_DOCS = 'https://github.com/JonImmsWordpressDev/strataWP/blob/main/docs/'

/** Compiler options a template needs without the monorepo's root tsconfig. */
const STANDALONE_COMPILER_OPTIONS = {
  target: 'ES2020',
  useDefineForClassFields: true,
  lib: ['ES2020', 'DOM', 'DOM.Iterable'],
  module: 'ESNext',
  skipLibCheck: true,
  moduleResolution: 'bundler',
  allowImportingTsExtensions: true,
  resolveJsonModule: true,
  isolatedModules: true,
  noEmit: true,
  jsx: 'react-jsx',
  jsxImportSource: 'react',
  strict: true,
  noUnusedLocals: true,
  noUnusedParameters: true,
  noFallthroughCasesInSwitch: true,
}

const CORE_README_SECTION = `## StrataWP core

The theme ships StrataWP core in \`vendor/stratawp/core\`, so it boots without Composer. \`composer.json\` also requires the \`stratawp/core\` package (from the read-only [stratawp-core](https://github.com/JonImmsWordpressDev/stratawp-core) mirror), so \`composer install\` replaces that copy with a core release, and this updates it:

\`\`\`bash
composer update stratawp/core
\`\`\`

\`stratawp bundle\` puts core into the production bundle either way. A child theme of this theme should use the same core release: both register the same \`StrataWP\\\` classes, and PHP loads each class only once.

`

/** Replaces the monorepo setup steps: a scaffolded theme already is its own project. */
const INSTALL_README_SECTION = `### Set up the theme

1. Put this folder in \`wp-content/themes\`, or link it there:

   \`\`\`bash
   ln -s "$(pwd)" /path/to/wordpress/wp-content/themes/
   \`\`\`

2. Install the packages and build the theme. Without a build it has no styles:

   \`\`\`bash
   pnpm install
   pnpm build
   \`\`\`

3. In WordPress, go to **Appearance → Themes** and activate it.

While you work, run \`pnpm dev\`: changes show in the browser as you save.

### Put it on a live site

\`\`\`bash
pnpm build
pnpm stratawp bundle --zip
\`\`\`

That makes a zip you can upload under **Appearance → Themes → Add New**. The server needs no Node or Composer.

### Check your code

\`\`\`bash
pnpm lint:js        # ESLint
pnpm lint:css       # Stylelint
pnpm lint:php       # WordPress coding standards (run \`composer install\` first)
pnpm format         # Prettier
pnpm typecheck
pnpm review         # WordPress theme review
\`\`\`
`

const json = (value) => JSON.stringify(value, null, 2) + '\n'

/** package.json: publishable, with the template's AI and review scripts. */
function transformPackageJson(text) {
  const pkg = JSON.parse(text)
  delete pkg.private
  const scripts = {}
  for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
    scripts[name === 'test:smoke' ? 'test:e2e' : name] = command
  }
  scripts['ai:setup'] = 'node scripts/ai-setup.mjs'
  scripts['ai:check'] = 'pnpm build && pnpm review'
  scripts.review = 'stratawp-review'
  pkg.scripts = scripts
  const devDependencies = { ...pkg.devDependencies, '@stratawp/theme-review': 'workspace:*' }
  pkg.devDependencies = Object.fromEntries(
    Object.entries(devDependencies).sort(([a], [b]) => a.localeCompare(b))
  )
  return json(pkg)
}

/** composer.json: core comes from the vendored copy or the mirror (customize-theme.ts), never a path repository. */
function transformComposerJson(text) {
  const composer = JSON.parse(text)
  composer.description = composer.description?.replace(/ example theme\b/, ' theme')
  if (composer.require) delete composer.require['stratawp/core']
  if (Array.isArray(composer.repositories)) {
    composer.repositories = composer.repositories.filter((repo) => repo?.type !== 'path')
    if (composer.repositories.length === 0) delete composer.repositories
  }
  return json(composer)
}

/** tsconfig.json: inline the root options instead of extending ../../tsconfig.json. */
function transformTsconfig(text) {
  const config = JSON.parse(text)
  if (config.extends === '../../tsconfig.json') {
    delete config.extends
    config.compilerOptions = { ...STANDALONE_COMPILER_OPTIONS, ...config.compilerOptions }
    // The example only turns these root options off again; a template never had them.
    delete config.compilerOptions.composite
    delete config.compilerOptions.incremental
  }
  if (typeof config.extends === 'string') {
    throw new Error(
      `tsconfig.json extends ${config.extends}, which a scaffolded theme does not have`
    )
  }
  return json(config)
}

/** README.md: setup for a scaffolded theme, absolute docs links, and how the theme gets StrataWP core. */
function transformReadme(text) {
  const setup = /### Recommended: Symlink Setup\n[\s\S]*?(?=\n## )/
  if (!setup.test(text)) {
    throw new Error('README.md has no "### Recommended: Symlink Setup" section to replace')
  }
  const anchor = '\n## Quality\n'
  if (!text.includes(anchor)) {
    throw new Error('README.md has no "## Quality" section to put the StrataWP core section before')
  }
  return text
    .replace(setup, () => INSTALL_README_SECTION)
    .replace(/^(?:basic|advanced|store)-theme\/$/m, 'your-theme/')
    .replace(/\]\(\.\.\/\.\.\/docs\//g, `](${GITHUB_DOCS}`)
    .replace(anchor, `\n${CORE_README_SECTION}## Quality\n`)
}

const TRANSFORMS = {
  'package.json': transformPackageJson,
  'composer.json': transformComposerJson,
  'tsconfig.json': transformTsconfig,
  'README.md': transformReadme,
}

const matches = (rel, list) =>
  list.some((entry) => (entry.endsWith('/') ? rel.startsWith(entry) : rel === entry))

/** Files git tracks in an example, as forward-slash paths relative to it. */
function exampleFiles(exampleDir) {
  const out = execFileSync('git', ['ls-files', '-z', '--', '.'], {
    cwd: exampleDir,
    encoding: 'utf8',
  })
  return out
    .split('\0')
    .filter(Boolean)
    .filter((rel) => existsSync(join(exampleDir, rel)))
    .filter((rel) => !matches(rel, EXAMPLE_ONLY))
    .filter((rel) => !rel.split('/').some((part) => IGNORED_DIRS.has(part)))
}

/** Every file on disk in a template, skipping installs and build output. */
async function templateFiles(dir, base = dir) {
  if (!existsSync(dir)) return []
  const files = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue
      files.push(...(await templateFiles(join(dir, entry.name), base)))
    } else {
      files.push(relative(base, join(dir, entry.name)).split(sep).join('/'))
    }
  }
  return files
}

/** The template a sync would write: path -> contents. */
export async function renderTemplate(theme) {
  const exampleDir = join(repoRoot, 'examples', theme)
  const rendered = new Map()
  for (const rel of exampleFiles(exampleDir)) {
    const contents = await readFile(join(exampleDir, rel))
    const transform = TRANSFORMS[rel]
    rendered.set(
      rel,
      transform ? await formatted(rel, transform(contents.toString('utf8'))) : contents
    )
  }
  return rendered
}

/** A transformed file, formatted the way the repo's Prettier check expects. */
async function formatted(rel, text) {
  const filepath = join(cliRoot, 'templates', '_', rel)
  const options = (await prettier.resolveConfig(filepath)) ?? {}
  return Buffer.from(await prettier.format(text, { ...options, filepath }))
}

async function removeEmptyDirs(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name)) {
      const child = join(dir, entry.name)
      await removeEmptyDirs(child)
      if ((await readdir(child)).length === 0) await rmdir(child)
    }
  }
}

async function main() {
  const check = process.argv.includes('--check')
  const changes = []

  for (const theme of THEMES) {
    const templateDir = join(cliRoot, 'templates', theme)
    const rendered = await renderTemplate(theme)

    for (const [rel, contents] of rendered) {
      const target = join(templateDir, rel)
      const current = existsSync(target) ? await readFile(target) : null
      if (current && current.equals(contents)) continue
      changes.push(`${current ? 'update' : 'add'} templates/${theme}/${rel}`)
      if (!check) {
        await mkdir(dirname(target), { recursive: true })
        await writeFile(target, contents)
      }
    }

    for (const rel of await templateFiles(templateDir)) {
      if (rendered.has(rel) || matches(rel, TEMPLATE_ONLY)) continue
      changes.push(`remove templates/${theme}/${rel}`)
      if (!check) await rm(join(templateDir, rel))
    }
    if (!check) await removeEmptyDirs(templateDir)
  }

  for (const change of changes) console.log(`sync-templates: ${change}`)
  if (check && changes.length > 0) {
    console.error(
      `sync-templates: ${changes.length} template file(s) differ from the examples. ` +
        'Edit examples/*-theme, then run `pnpm --filter @stratawp/cli sync:templates`.'
    )
    process.exit(1)
  }
  if (changes.length === 0) console.log('sync-templates: templates match the examples')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main()
}
