/**
 * Pure helpers for mapping WordPress script packages to their browser globals
 * and script handles, and for planning the build output of a block.json.
 */

/** @wordpress packages that are bundled into the output instead of externalised. */
export const BUNDLED_WP_PACKAGES: readonly string[] = [
  '@wordpress/icons',
  '@wordpress/interface',
  '@wordpress/dataviews',
]

const WP_SCOPE = '@wordpress/'

const REACT_GLOBALS: Record<string, string> = {
  react: 'React',
  'react-dom': 'ReactDOM',
  'react/jsx-runtime': 'ReactJSXRuntime',
}

const REACT_HANDLES: Record<string, string> = {
  react: 'react',
  'react-dom': 'react-dom',
  'react/jsx-runtime': 'react-jsx-runtime',
}

function wpPackageName(id: string): string | null {
  if (!id.startsWith(WP_SCOPE) || BUNDLED_WP_PACKAGES.includes(id)) return null
  const name = id.slice(WP_SCOPE.length)
  return name.length > 0 ? name : null
}

/** Browser global for a module id (for example `wp.blockEditor`), or null if it is not external. */
export function wpGlobalFor(id: string): string | null {
  if (id in REACT_GLOBALS) return REACT_GLOBALS[id]
  const name = wpPackageName(id)
  if (!name) return null
  const camel = name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase())
  return `wp.${camel}`
}

/** WordPress script handle for a module id (for example `wp-block-editor`), or null. */
export function wpHandleFor(id: string): string | null {
  if (id in REACT_HANDLES) return REACT_HANDLES[id]
  const name = wpPackageName(id)
  return name ? `wp-${name}` : null
}

/**
 * Script module id for an import in a `viewScriptModule` entry, or null if it
 * is bundled. Every `@wordpress/*` package except the bundled ones stays an
 * external module import (`@wordpress/interactivity`, ...), resolved by
 * WordPress's import map at runtime.
 */
export function wpModuleIdFor(id: string): string | null {
  return wpPackageName(id) ? id : null
}

/**
 * Render the `*.asset.php` file of a script module, the way `wp-scripts`
 * does: static imports are plain ids, dynamic imports are
 * `array( 'id' => ..., 'import' => 'dynamic' )`. An id imported both ways is
 * listed once, as static.
 */
export function renderModuleAssetPhp(
  staticIds: string[],
  dynamicIds: string[],
  version: string
): string {
  const statics = [...new Set(staticIds)].sort()
  const dynamics = [...new Set(dynamicIds)].filter((id) => !statics.includes(id)).sort()
  const items = [
    ...statics.map((id) => `'${id}'`),
    ...dynamics.map((id) => `array( 'id' => '${id}', 'import' => 'dynamic' )`),
  ]
  const depsPhp = items.length > 0 ? `array( ${items.join(', ')} )` : 'array()'
  return `<?php return array( 'dependencies' => ${depsPhp}, 'version' => '${version}' );\n`
}

/** Render the contents of a `*.asset.php` file. */
export function renderAssetPhp(dependencies: string[], version: string): string {
  const deps = [...new Set(dependencies)].sort()
  const list = deps.map((d) => `'${d}'`).join(', ')
  const depsPhp = deps.length > 0 ? `array( ${list} )` : 'array()'
  return `<?php return array( 'dependencies' => ${depsPhp}, 'version' => '${version}' );\n`
}

const SCRIPT_FIELDS = ['editorScript', 'script', 'viewScript'] as const
/**
 * Script-module fields. Their `file:` sources compile to ES modules that keep
 * `@wordpress/*` script modules (for example `@wordpress/interactivity`) as
 * module imports.
 */
const MODULE_FIELDS = ['viewScriptModule'] as const
const COPY_FIELDS = ['render', 'style', 'editorStyle', 'viewStyle'] as const

const FILE_PREFIX = 'file:./'

function relativePath(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith(FILE_PREFIX)
    ? value.slice(FILE_PREFIX.length)
    : null
}

function compiledName(src: string): string {
  const base = src.split('/').pop() ?? src
  return base.replace(/\.[^./]+$/, '') + '.js'
}

/**
 * Rewrite script and script-module `file:` sources in a block.json to their
 * compiled `.js` names, and list which files to compile (as classic scripts or
 * as ES modules) and which to copy unchanged.
 */
export function planBlockJson(meta: Record<string, unknown>): {
  blockJson: Record<string, unknown>
  scripts: Array<{ src: string; out: string }>
  modules: Array<{ src: string; out: string }>
  copies: string[]
} {
  const blockJson: Record<string, unknown> = { ...meta }
  const scripts: Array<{ src: string; out: string }> = []
  const modules: Array<{ src: string; out: string }> = []
  const copies: string[] = []

  const rewriter =
    (list: Array<{ src: string; out: string }>) =>
    (value: string): string => {
      const src = relativePath(value)
      if (src === null) return value
      const out = compiledName(src)
      if (!list.some((s) => s.src === src)) list.push({ src, out })
      return `${FILE_PREFIX}${out}`
    }

  const rewriteFields = (fields: readonly string[], rewrite: (value: string) => string): void => {
    for (const field of fields) {
      const value = meta[field]
      if (typeof value === 'string') blockJson[field] = rewrite(value)
      else if (Array.isArray(value))
        blockJson[field] = value.map((v) => (typeof v === 'string' ? rewrite(v) : v))
    }
  }

  rewriteFields(SCRIPT_FIELDS, rewriter(scripts))
  rewriteFields(MODULE_FIELDS, rewriter(modules))

  const outs = new Map<string, string>()
  for (const { src, out } of [...scripts, ...modules]) {
    const other = outs.get(out)
    if (other !== undefined) {
      const name = typeof meta.name === 'string' ? meta.name : 'unknown block'
      const reason =
        other === src
          ? `"${src}" is used both as a classic script and as a script module`
          : `"${other}" and "${src}" both compile to "${out}"`
      throw new Error(`[stratawp:blocks] ${name}: block.json ${reason}. Use separate files.`)
    }
    outs.set(out, src)
  }

  for (const field of COPY_FIELDS) {
    const value = meta[field]
    const values = Array.isArray(value) ? value : [value]
    for (const v of values) {
      const src = relativePath(v)
      if (src !== null && !copies.includes(src)) copies.push(src)
    }
  }

  return { blockJson, scripts, modules, copies }
}
