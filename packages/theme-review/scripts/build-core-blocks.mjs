#!/usr/bin/env node
// Builds src/data/core-blocks.json, the snapshot of core block names, attributes and the
// supports that add attributes, from the pinned @wordpress/block-library dev dependency.
// THEME-015 reads the snapshot so @stratawp/theme-review keeps zero runtime dependencies.
//
// Refresh after bumping @wordpress/block-library in package.json:
//   pnpm --filter @stratawp/theme-review blocks:snapshot
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const PACKAGE = '@wordpress/block-library'
const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const SNAPSHOT_PATH = join(packageDir, 'src/data/core-blocks.json')

/** The `supports` keys that add attributes to a block (see supportAttributes in THEME-015). */
const SUPPORT_KEYS = [
  'align',
  'allowedBlocks',
  'anchor',
  'ariaLabel',
  'border',
  'color',
  'customClassName',
  'layout',
  'typography',
  '__experimentalBorder',
  '__experimentalLayout',
  '__experimentalSettings',
]

const sortKeys = (object) =>
  Object.fromEntries(Object.entries(object).sort(([a], [b]) => a.localeCompare(b)))

function attributesOf(attributes = {}) {
  const out = {}
  for (const [name, schema] of Object.entries(attributes)) {
    const entry = {}
    if (schema.type !== undefined) entry.type = schema.type
    if (Array.isArray(schema.enum)) entry.enum = schema.enum
    if (schema.source !== undefined) entry.source = schema.source
    out[name] = entry
  }
  return sortKeys(out)
}

/** Of an object-valued support, the sub-keys that add attributes; other keys are dropped. */
const SUB_KEYS = {
  border: ['color'],
  color: ['background', 'gradient', 'gradients', 'link', 'text'],
  typography: ['fitText', 'fontFamily', 'fontSize', '__experimentalFontFamily'],
  __experimentalBorder: ['color'],
}

function supportsOf(supports = {}) {
  const out = {}
  for (const key of SUPPORT_KEYS) {
    const value = supports[key]
    if (value === undefined) continue
    const keep = SUB_KEYS[key]
    out[key] =
      keep && value !== null && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(keep.filter((sub) => sub in value).map((sub) => [sub, value[sub]]))
        : value
  }
  return out
}

/** `name: { type: 'string'` (or a list of types) in a deprecation's attribute definitions. */
const DEPRECATED_ATTRIBUTE =
  /\b([A-Za-z_$][\w$]*)\s*:\s*\{\s*type\s*:\s*(['"][\w-]+['"]|\[[^\]]*\])/g
const RELATIVE_IMPORT = /\bfrom\s+['"](\.{1,2}\/[^'"]+)['"]/g

/** The deprecation source files of one block: `deprecated*.js` and their deprecation imports. */
function deprecationFiles(blockDir) {
  const queue = readdirSync(blockDir)
    .filter((name) => /deprecat/.test(name) && name.endsWith('.js'))
    .map((name) => join(blockDir, name))
  const seen = new Set()
  while (queue.length > 0) {
    const file = queue.shift()
    if (seen.has(file) || !existsSync(file)) continue
    seen.add(file)
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(RELATIVE_IMPORT)) {
      if (!/deprecat/.test(spec)) continue
      const target = resolve(dirname(file), spec)
      queue.push(target.endsWith('.js') ? target : `${target}.js`)
    }
  }
  return [...seen]
}

/**
 * Attributes that older versions of a block declared, read statically from its deprecations,
 * which WordPress still parses and migrates. The deprecations cannot be imported in Node, so
 * this reads `name: { type: ... }` out of the source. Only names, or types, that the current
 * block.json lacks are kept.
 */
function deprecatedOf(blockDir, current) {
  const found = {}
  for (const file of deprecationFiles(blockDir)) {
    for (const [, name, rawType] of readFileSync(file, 'utf8').matchAll(DEPRECATED_ATTRIBUTE)) {
      const types = [JSON.parse(rawType.replace(/'/g, '"'))].flat()
      found[name] = [...new Set([...(found[name] ?? []), ...types])]
    }
  }
  const out = {}
  for (const [name, types] of Object.entries(found)) {
    const currentTypes = [current[name]?.type ?? []].flat()
    const extra = types.filter((type) => !currentTypes.includes(type)).sort()
    if (!current[name] || extra.length > 0)
      out[name] = { type: current[name] ? extra : types.sort() }
  }
  return sortKeys(out)
}

/** Reads every block.json of the installed block library into the snapshot object. */
export function buildSnapshot() {
  const require = createRequire(join(packageDir, 'package.json'))
  const pkgJson = require.resolve(`${PACKAGE}/package.json`)
  const { version } = JSON.parse(readFileSync(pkgJson, 'utf8'))
  const srcDir = join(dirname(pkgJson), 'src')

  const blocks = {}
  for (const dir of readdirSync(srcDir).sort()) {
    const blockDir = join(srcDir, dir)
    const file = join(blockDir, 'block.json')
    if (!existsSync(file)) continue
    const json = JSON.parse(readFileSync(file, 'utf8'))
    const attributes = attributesOf(json.attributes)
    const deprecated = deprecatedOf(blockDir, attributes)
    blocks[json.name] = {
      attributes,
      ...(Object.keys(deprecated).length > 0 && { deprecated }),
      supports: supportsOf(json.supports),
    }
  }

  return { source: PACKAGE, version, blocks: sortKeys(blocks) }
}

async function main() {
  const snapshot = buildSnapshot()
  const prettier = await import('prettier')
  const options = (await prettier.resolveConfig(SNAPSHOT_PATH)) ?? {}
  const text = await prettier.format(JSON.stringify(snapshot), {
    ...options,
    filepath: SNAPSHOT_PATH,
  })
  writeFileSync(SNAPSHOT_PATH, text)
  console.log(
    `Wrote ${Object.keys(snapshot.blocks).length} blocks from ${PACKAGE} ${snapshot.version} to ${SNAPSHOT_PATH}`
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
