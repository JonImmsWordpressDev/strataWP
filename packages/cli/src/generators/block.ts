/**
 * Pure block generator core.
 * No process.exit, console.*, ora, fs, or process.cwd() calls.
 *
 * By default the block is dynamic: it renders on the front end via a
 * server-side `render.php` callback (declared as `render` in block.json), and
 * index.tsx registers the editor `edit` component with `save: () => null`, so
 * no saved markup exists. Options:
 *
 * - `static`: a `save.tsx` component writes the markup into the post instead,
 *   and there is no render.php.
 * - `js`: plain JavaScript (`index.js`, `edit.jsx`, `save.jsx`, `view.js`)
 *   instead of TypeScript.
 * - `interactive`: a `view.ts` script module (`viewScriptModule`) with an
 *   Interactivity API store, and directives in render.php.
 * - `viewScript`: a `view.ts` classic script (`viewScript`), built as an IIFE
 *   with a `view.asset.php`.
 * - `phpOnly`: no JavaScript at all, only `block.json` (with
 *   `supports.autoRegister`), `render.php` and `style.css`. WordPress 7.0 and
 *   later register it in the editor from the server, with controls for its
 *   attributes (`attributes`).
 */
import { toTitle } from '../utils/validation'
import type { GeneratedFile, GenerateResult } from './types'

export interface GenerateBlockOptions {
  name: string
  namespace: string
  category: string
  styleFramework: 'none' | 'tailwind' | 'unocss'
  /**
   * Add a front-end script module (`view.ts`, block.json `viewScriptModule`)
   * with a minimal Interactivity API store, and directives in render.php.
   */
  interactive?: boolean
  /** Write plain JavaScript (`.js`, and `.jsx` for components) instead of TypeScript. */
  js?: boolean
  /** A static block: `save` writes the markup, no render.php. Not with `interactive`. */
  static?: boolean
  /** Add a classic front-end script (`view.ts`, block.json `viewScript`). Not with `interactive`. */
  viewScript?: boolean
  /**
   * A PHP-only block: no editor script, `supports.autoRegister` (WordPress 7.0+).
   * Not with `js`, `static`, `interactive` or `viewScript`.
   */
  phpOnly?: boolean
  /** block.json attributes as `name:type` (only with `phpOnly`). */
  attributes?: string[]
}

/** Attribute types WordPress builds editor controls for in a PHP-only block. */
export const PHP_ONLY_ATTRIBUTE_TYPES = ['string', 'number', 'integer', 'boolean'] as const

const ATTRIBUTE_NAME = /^[a-zA-Z][a-zA-Z0-9_]*$/

/**
 * Parse `--attr name:type` values into block.json attributes. Throws on a
 * malformed entry, an unknown type or a repeated name.
 */
export function parseBlockAttributes(
  specs: string[]
): Record<string, { type: (typeof PHP_ONLY_ATTRIBUTE_TYPES)[number] }> {
  const attributes: Record<string, { type: (typeof PHP_ONLY_ATTRIBUTE_TYPES)[number] }> = {}
  for (const spec of specs) {
    const [name, type, ...rest] = spec.split(':').map((part) => part.trim())
    if (!name || !type || rest.length > 0) {
      throw new Error(`--attr "${spec}" must be name:type, for example title:string.`)
    }
    if (!ATTRIBUTE_NAME.test(name)) {
      throw new Error(
        `--attr "${spec}": the name must start with a letter and use only letters, digits and underscores.`
      )
    }
    if (!(PHP_ONLY_ATTRIBUTE_TYPES as readonly string[]).includes(type)) {
      throw new Error(
        `--attr "${spec}": the type must be one of ${PHP_ONLY_ATTRIBUTE_TYPES.join(', ')}.`
      )
    }
    if (name in attributes) throw new Error(`--attr "${name}" is given twice.`)
    attributes[name] = { type: type as (typeof PHP_ONLY_ATTRIBUTE_TYPES)[number] }
  }
  return attributes
}

interface BlockShape {
  interactive: boolean
  isStatic: boolean
  viewScript: boolean
  /** `ts` or `js`, for files without JSX. */
  scriptExt: string
  /** `tsx` or `jsx`, for components. */
  componentExt: string
}

// ---------------------------------------------------------------------------
// Internal content builders (no I/O)
// ---------------------------------------------------------------------------

/** Says why an echo in render.php needs no escaping function (WordPress coding standards). */
const ESCAPED =
  ' // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Already escaped'

function buildBlockConfig(
  name: string,
  slug: string,
  namespace: string,
  category: string,
  shape: BlockShape
): string {
  const { interactive, isStatic, viewScript, scriptExt } = shape
  const index = scriptExt === 'ts' ? 'index.tsx' : 'index.js'
  const config: Record<string, unknown> = {
    $schema: 'https://schemas.wp.org/trunk/block.json',
    apiVersion: 3,
    name: `${namespace}/${slug}`,
    title: name,
    category,
    icon: 'smiley',
    description: `${name} block`,
    supports: {
      html: false,
      align: true,
      ...(interactive ? { interactivity: true } : {}),
    },
    attributes: {},
    editorScript: `file:./${index}`,
    ...(interactive ? { viewScriptModule: `file:./view.${scriptExt}` } : {}),
    ...(viewScript ? { viewScript: `file:./view.${scriptExt}` } : {}),
    ...(isStatic ? {} : { render: 'file:./render.php' }),
    style: 'file:./style.css',
  }
  return JSON.stringify(config, null, 2) + '\n'
}

function buildPhpOnlyConfig(
  name: string,
  slug: string,
  namespace: string,
  category: string,
  attributes: Record<string, { type: string }>
): string {
  const config = {
    $schema: 'https://schemas.wp.org/trunk/block.json',
    apiVersion: 3,
    name: `${namespace}/${slug}`,
    title: name,
    category,
    icon: 'smiley',
    description: `${name} block`,
    supports: {
      html: false,
      align: true,
      // WordPress 7.0+: registers the block in the editor without a script,
      // previews it with render.php and adds controls for its attributes.
      autoRegister: true,
    },
    attributes,
    render: 'file:./render.php',
    style: 'file:./style.css',
  }
  return JSON.stringify(config, null, 2) + '\n'
}

function buildPhpOnlyRender(
  name: string,
  namespace: string,
  framework: string,
  attributes: Record<string, { type: string }>
): string {
  const useFramework = framework === 'tailwind' || framework === 'unocss'
  const wrapperArgs = useFramework ? " array( 'class' => 'p-4 bg-gray-100 rounded-lg' ) " : ''
  const headingClasses = useFramework ? ' class="text-2xl font-bold mb-2"' : ''
  const names = Object.keys(attributes)
  const attributeDocs =
    names.length > 0
      ? `\n *\n * Attributes (block.json):\n${names
          .map((attr) => ` * - $attributes['${attr}'] (${attributes[attr].type})`)
          .join('\n')}`
      : ''

  return `<?php
/**
 * ${name} Block Render
 *
 * A PHP-only block: there is no editor script. WordPress 7.0+ registers it in
 * the editor from block.json (supports.autoRegister) and previews this file.${attributeDocs}
 *
 * @param array $attributes Block attributes
 * @param string $content Block content
 * @return string Rendered block
 */

$block_wrapper_attributes = get_block_wrapper_attributes(${wrapperArgs});
?>

<div <?php echo $block_wrapper_attributes;${ESCAPED} ?>>
	<h3${headingClasses}><?php echo esc_html__( '${name}', '${namespace}' ); ?></h3>
	<!-- Add your dynamic content here -->
</div>
`
}

/** The interface name @stratawp/vite-plugin gives a block's attribute types. */
function attributesInterface(slug: string): string {
  const pascal = slug
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')
  return `${pascal}Attributes`
}

/**
 * block-attributes.ts for a block with no attributes yet, byte for byte what
 * @stratawp/vite-plugin writes (block-types.test.ts compares the two), so a new
 * block type-checks before the first build. The plugin rewrites it from then on.
 */
function buildBlockAttributeTypes(slug: string, namespace: string): string {
  return `/**
 * AUTO-GENERATED by @stratawp/vite-plugin from block.json — do not edit.
 *
 * Regenerate by building the theme (\`pnpm build\`). The committed copy is
 * verified by the \`contracts:types:check\` drift gate.
 *
 * Block: ${namespace}/${slug}
 */

export interface ${attributesInterface(slug)} {}
`
}

function buildBlockIndex(slug: string, isStatic: boolean, js: boolean): string {
  // TypeScript: block.json carries the title, category and attributes the types
  // require; the cast narrows its JSON-widened values to what they accept.
  const attributes = attributesInterface(slug)
  const imports = js
    ? `import { registerBlockType } from '@wordpress/blocks'`
    : `import { registerBlockType, type BlockConfiguration } from '@wordpress/blocks'`
  const config = js ? 'metadata.name' : `metadata as BlockConfiguration<${attributes}>`
  const types = js ? '' : `import type { ${attributes} } from './block-attributes'\n`
  if (isStatic) {
    return `${imports}
import metadata from './block.json'
import Edit from './edit'
import save from './save'
${types}
registerBlockType(${config}, {
  edit: Edit,
  save, // Static block: the saved markup is stored in the post
})
`
  }
  return `${imports}
import metadata from './block.json'
import Edit from './edit'
${types}
registerBlockType(${config}, {
  edit: Edit,
  save: () => null, // Dynamic block, rendered by render.php
})
`
}

function buildBlockSave(name: string, framework: string): string {
  const useFramework = framework === 'tailwind' || framework === 'unocss'
  const headingClasses = useFramework ? ' className="text-2xl font-bold mb-2"' : ''

  return `import { useBlockProps } from '@wordpress/block-editor'

// Changing this markup invalidates blocks already saved in posts: add a
// \`deprecated\` entry in index when you change it.
export default function save() {
  const blockProps = useBlockProps.save(${useFramework ? "{ className: 'p-4 bg-gray-100 rounded-lg' }" : ''})

  return (
    <div {...blockProps}>
      <h3${headingClasses}>${name}</h3>
    </div>
  )
}
`
}

function buildBlockEdit(name: string, framework: string): string {
  const useTailwind = framework === 'tailwind'
  const useUno = framework === 'unocss'
  const headingClasses = useTailwind || useUno ? ' className="text-2xl font-bold mb-2"' : ''

  return `import { useBlockProps } from '@wordpress/block-editor'

export default function Edit() {
  const blockProps = useBlockProps(${useTailwind || useUno ? "{ className: 'p-4 bg-gray-100 rounded-lg' }" : ''})

  return (
    <div {...blockProps}>
      <h3${headingClasses}>${name}</h3>
      <p>Edit your block here...</p>
    </div>
  )
}
`
}

function buildBlockRender(name: string, namespace: string, framework: string): string {
  const useTailwind = framework === 'tailwind'
  const useUno = framework === 'unocss'
  const wrapperArgs =
    useTailwind || useUno ? "array( 'class' => 'p-4 bg-gray-100 rounded-lg' )" : ''
  const headingClasses = useTailwind || useUno ? ' class="text-2xl font-bold mb-2"' : ''

  return `<?php
/**
 * ${name} Block Render
 *
 * @param array $attributes Block attributes
 * @param string $content Block content
 * @return string Rendered block
 */

$block_wrapper_attributes = get_block_wrapper_attributes(${wrapperArgs ? ` ${wrapperArgs} ` : ''});
?>

<div <?php echo $block_wrapper_attributes;${ESCAPED} ?>>
	<h3${headingClasses}><?php echo esc_html__( '${name}', '${namespace}' ); ?></h3>
	<!-- Add your dynamic content here -->
</div>
`
}

function buildInteractiveRender(
  name: string,
  slug: string,
  namespace: string,
  framework: string
): string {
  const useTailwind = framework === 'tailwind'
  const useUno = framework === 'unocss'
  const wrapperClass =
    useTailwind || useUno ? "\n\t\t'class'               => 'p-4 bg-gray-100 rounded-lg'," : ''
  const headingClasses = useTailwind || useUno ? ' class="text-2xl font-bold mb-2"' : ''

  return `<?php
/**
 * ${name} Block Render
 *
 * Renders the closed panel on the server; view.ts (a script module) toggles it
 * with the Interactivity API.
 *
 * @param array $attributes Block attributes
 * @param string $content Block content
 * @return string Rendered block
 */

$panel_id = wp_unique_id( '${namespace}-${slug}-' );

$block_wrapper_attributes = get_block_wrapper_attributes(
	array(${wrapperClass}
		'data-wp-interactive' => '${namespace}/${slug}',
	)
);
?>

<div
	<?php echo $block_wrapper_attributes;${ESCAPED} ?>

	<?php echo wp_interactivity_data_wp_context( array( 'isOpen' => false ) );${ESCAPED} ?>
>
	<h3${headingClasses}><?php echo esc_html__( '${name}', '${namespace}' ); ?></h3>
	<button
		type="button"
		aria-expanded="false"
		aria-controls="<?php echo esc_attr( $panel_id ); ?>"
		data-wp-on--click="actions.toggle"
		data-wp-bind--aria-expanded="context.isOpen"
	>
		<?php echo esc_html__( 'Toggle', '${namespace}' ); ?>
	</button>
	<div id="<?php echo esc_attr( $panel_id ); ?>" hidden data-wp-bind--hidden="!context.isOpen">
		<!-- Add your dynamic content here -->
	</div>
</div>
`
}

function buildBlockView(slug: string, namespace: string, js: boolean): string {
  if (js) {
    return `import { store, getContext } from '@wordpress/interactivity'

store('${namespace}/${slug}', {
  actions: {
    toggle() {
      const context = getContext()
      context.isOpen = !context.isOpen
    },
  },
})
`
  }
  return `import { store, getContext } from '@wordpress/interactivity'

interface Context {
  isOpen: boolean
}

store('${namespace}/${slug}', {
  actions: {
    toggle() {
      const context = getContext<Context>()
      context.isOpen = !context.isOpen
    },
  },
})
`
}

function buildClassicView(slug: string, namespace: string, js: boolean): string {
  const selector = `.wp-block-${namespace}-${slug}`
  const query = js ? 'querySelectorAll' : 'querySelectorAll<HTMLElement>'
  return `// Classic front-end script (block.json viewScript): WordPress loads it only on
// pages that show this block. Use viewScriptModule for Interactivity API stores.
const selector = '${selector}'

function init() {
  document.${query}(selector).forEach((block) => {
    block.classList.add('is-ready')
  })
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init)
} else {
  init()
}
`
}

function buildBlockStyles(slug: string, namespace: string, framework: string): string {
  const cssClass = `wp-block-${namespace}-${slug}`

  if (framework === 'tailwind' || framework === 'unocss') {
    return `/*
 * ${framework === 'tailwind' ? 'Tailwind CSS' : 'UnoCSS'} utilities are used inline.
 * Add custom styles here only if needed.
 */

.${cssClass} {
  /* Custom styles */
}
`
  }

  return `.${cssClass} {
  padding: 1rem;
  background-color: #f3f4f6;
  border-radius: 0.5rem;
}

.${cssClass} h3 {
  font-size: 1.5rem;
  font-weight: bold;
  margin-bottom: 0.5rem;
}
`
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * One half of a block name (`namespace/name`): what WordPress's block registry
 * accepts, a lowercase letter followed by lowercase letters, digits and hyphens.
 */
export const BLOCK_NAME_PART = /^[a-z][a-z0-9-]*$/

/**
 * Turn a theme identifier (a text domain, package name or folder name) into a
 * block namespace: drop an npm scope, lowercase it and replace anything WordPress
 * would reject with hyphens. Returns null when nothing usable is left.
 */
export function toBlockNamespace(value: string | undefined): string | null {
  if (!value) return null
  const cleaned = value
    .replace(/^@[^/]+\//, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[^a-z]+|-+$/g, '')
  return BLOCK_NAME_PART.test(cleaned) ? cleaned : null
}

export function generateBlock(options: GenerateBlockOptions): GenerateResult {
  const { name, namespace, category, styleFramework } = options
  const interactive = options.interactive === true
  const isStatic = options.static === true
  const viewScript = options.viewScript === true
  const js = options.js === true
  const phpOnly = options.phpOnly === true
  const attributeSpecs = options.attributes ?? []

  if (phpOnly) {
    const conflicts = [
      js && '--js',
      isStatic && '--static',
      interactive && '--interactive',
      viewScript && '--view-script',
    ].filter(Boolean)
    if (conflicts.length > 0) {
      throw new Error(
        `A PHP-only block has no JavaScript, so --php-only cannot be combined with ${conflicts.join(', ')}.`
      )
    }
  } else if (attributeSpecs.length > 0) {
    throw new Error('--attr is only for --php-only blocks. Add attributes to block.json by hand.')
  }
  if (interactive && isStatic) {
    throw new Error(
      'An interactive block needs render.php for its directives, so it cannot be static. Drop --static or --interactive.'
    )
  }
  if (interactive && viewScript) {
    throw new Error(
      '--interactive adds a view script module and --view-script a classic view script. Pick one.'
    )
  }

  const shape: BlockShape = {
    interactive,
    isStatic,
    viewScript,
    scriptExt: js ? 'js' : 'ts',
    componentExt: js ? 'jsx' : 'tsx',
  }
  const slug = name.trim().toLowerCase().replace(/\s+/g, '-')
  if (!BLOCK_NAME_PART.test(slug)) {
    throw new Error(
      `"${name}" can't be a block name: use letters, numbers, spaces and hyphens, starting with a letter (it becomes "${slug}").`
    )
  }
  if (!BLOCK_NAME_PART.test(namespace)) {
    throw new Error(
      `"${namespace}" can't be a block namespace: use lowercase letters, numbers and hyphens, starting with a letter. WordPress skips blocks whose name is not "namespace/name" in that form.`
    )
  }
  // The editor and the generated markup show a readable title, whatever form the name took.
  const title = toTitle(name)
  const dir = `src/blocks/${slug}`

  if (phpOnly) {
    const attributes = parseBlockAttributes(attributeSpecs)
    const phpFiles: GeneratedFile[] = [
      {
        path: `${dir}/block.json`,
        content: buildPhpOnlyConfig(title, slug, namespace, category, attributes),
      },
      {
        path: `${dir}/render.php`,
        content: buildPhpOnlyRender(title, namespace, styleFramework, attributes),
      },
      { path: `${dir}/style.css`, content: buildBlockStyles(slug, namespace, styleFramework) },
    ]
    return {
      files: phpFiles,
      messages: [`Block "${name}" created!`, ...phpFiles.map((file) => `  ${file.path}`)],
    }
  }

  const files: GeneratedFile[] = [
    {
      path: `${dir}/block.json`,
      content: buildBlockConfig(title, slug, namespace, category, shape),
    },
    {
      path: `${dir}/${js ? 'index.js' : 'index.tsx'}`,
      content: buildBlockIndex(slug, isStatic, js),
    },
    {
      path: `${dir}/edit.${shape.componentExt}`,
      content: buildBlockEdit(title, styleFramework),
    },
  ]
  if (!js) {
    files.push({
      path: `${dir}/block-attributes.ts`,
      content: buildBlockAttributeTypes(slug, namespace),
    })
  }
  if (isStatic) {
    files.push({
      path: `${dir}/save.${shape.componentExt}`,
      content: buildBlockSave(title, styleFramework),
    })
  } else {
    files.push({
      path: `${dir}/render.php`,
      content: interactive
        ? buildInteractiveRender(title, slug, namespace, styleFramework)
        : buildBlockRender(title, namespace, styleFramework),
    })
  }
  files.push({
    path: `${dir}/style.css`,
    content: buildBlockStyles(slug, namespace, styleFramework),
  })
  if (interactive) {
    files.push({
      path: `${dir}/view.${shape.scriptExt}`,
      content: buildBlockView(slug, namespace, js),
    })
  }
  if (viewScript) {
    files.push({
      path: `${dir}/view.${shape.scriptExt}`,
      content: buildClassicView(slug, namespace, js),
    })
  }

  const messages = [`Block "${name}" created!`, ...files.map((file) => `  ${file.path}`)]

  return { files, messages }
}
