/**
 * Pure block generator core.
 * No process.exit, console.*, ora, fs, or process.cwd() calls.
 *
 * Every StrataWP block is dynamic: it renders on the front end via a
 * server-side `render.php` callback (declared as `render` in block.json). The
 * framework ships no static (save.js / save.tsx) blocks, so the generator
 * always emits a render.php; index.tsx registers the editor `edit` component
 * with `save: () => null`, so no saved markup exists. With `interactive`, it
 * also emits a `view.ts` script module with an Interactivity API store.
 */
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
}

// ---------------------------------------------------------------------------
// Internal content builders (no I/O)
// ---------------------------------------------------------------------------

function buildBlockConfig(
  name: string,
  slug: string,
  namespace: string,
  category: string,
  interactive: boolean
): string {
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
    editorScript: 'file:./index.tsx',
    ...(interactive ? { viewScriptModule: 'file:./view.ts' } : {}),
    render: 'file:./render.php',
    style: 'file:./style.css',
  }
  return JSON.stringify(config, null, 2)
}

function buildBlockIndex(): string {
  return `import { registerBlockType } from '@wordpress/blocks'
import metadata from './block.json'
import Edit from './edit'

registerBlockType(metadata.name, {
  edit: Edit,
  save: () => null, // Dynamic block, rendered by render.php
})
`
}

function buildBlockEdit(name: string, framework: string): string {
  const useTailwind = framework === 'tailwind'
  const useUno = framework === 'unocss'
  const headingClasses = useTailwind || useUno ? 'className="text-2xl font-bold mb-2"' : ''

  return `import { useBlockProps } from '@wordpress/block-editor'

export default function Edit() {
  const blockProps = useBlockProps(${useTailwind || useUno ? "{ className: 'p-4 bg-gray-100 rounded-lg' }" : ''})

  return (
    <div {...blockProps}>
      <h3 ${headingClasses}>${name}</h3>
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

<div <?php echo $block_wrapper_attributes; ?>>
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
  const wrapperClass = useTailwind || useUno ? "'class' => 'p-4 bg-gray-100 rounded-lg', " : ''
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

$block_wrapper_attributes = get_block_wrapper_attributes( array( ${wrapperClass}'data-wp-interactive' => '${namespace}/${slug}' ) );
?>

<div <?php echo $block_wrapper_attributes; ?> <?php echo wp_interactivity_data_wp_context( array( 'isOpen' => false ) ); ?>>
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

function buildBlockView(slug: string, namespace: string): string {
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

export function generateBlock(options: GenerateBlockOptions): GenerateResult {
  const { name, namespace, category, styleFramework } = options
  const interactive = options.interactive === true

  const slug = name.toLowerCase().replace(/\s+/g, '-')
  const dir = `src/blocks/${slug}`

  const files: GeneratedFile[] = [
    {
      path: `${dir}/block.json`,
      content: buildBlockConfig(name, slug, namespace, category, interactive),
    },
    {
      path: `${dir}/index.tsx`,
      content: buildBlockIndex(),
    },
    {
      path: `${dir}/edit.tsx`,
      content: buildBlockEdit(name, styleFramework),
    },
    {
      path: `${dir}/render.php`,
      content: interactive
        ? buildInteractiveRender(name, slug, namespace, styleFramework)
        : buildBlockRender(name, namespace, styleFramework),
    },
    {
      path: `${dir}/style.css`,
      content: buildBlockStyles(slug, namespace, styleFramework),
    },
  ]
  if (interactive) {
    files.push({ path: `${dir}/view.ts`, content: buildBlockView(slug, namespace) })
  }

  const messages = [
    `Block "${name}" created!`,
    `  ${dir}/block.json`,
    `  ${dir}/index.tsx`,
    `  ${dir}/edit.tsx`,
    `  ${dir}/render.php`,
    `  ${dir}/style.css`,
    ...(interactive ? [`  ${dir}/view.ts`] : []),
  ]

  return { files, messages }
}
