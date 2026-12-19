/**
 * Pure block pattern generator core.
 * No process.exit, console.*, ora, fs, or process.cwd() calls.
 */
import { slugify } from '../utils/validation'
import type { GenerateResult } from './types'

export interface GeneratePatternOptions {
  name: string
  /** The theme's text domain: the pattern slug namespace and the gettext domain. */
  textDomain: string
  /** Pattern category slugs for the `Categories` header. Defaults to `featured`. */
  categories?: string[]
  /** Block names for the `Block Types` header, e.g. `core/post-content`. */
  blockTypes?: string[]
  /** `false` writes `Inserter: no`, hiding the pattern from the inserter. */
  inserter?: boolean
}

const TEXT_DOMAIN = /^[A-Za-z0-9_-]+$/
const CATEGORY = /^[a-z0-9][a-z0-9_-]*$/
const BLOCK_TYPE = /^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/

/** "call-to-action" becomes "Call To Action". */
function toTitle(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/** The pattern file: header, then native block markup with translatable strings. */
export function generatePatternPHP(options: {
  title: string
  slug: string
  textDomain: string
  categories: string[]
  blockTypes: string[]
  inserter: boolean
}): string {
  const { title, slug, textDomain, categories, blockTypes, inserter } = options
  const t = (text: string) => `<?php esc_html_e( '${text}', '${textDomain}' ); ?>`

  const header = [
    `Title: ${title}`,
    `Slug: ${textDomain}/${slug}`,
    `Categories: ${categories.join(', ')}`,
    ...(blockTypes.length > 0 ? [`Block Types: ${blockTypes.join(', ')}`] : []),
    ...(inserter ? [] : ['Inserter: no']),
  ]

  return `<?php
/**
${header.map((line) => ` * ${line}`).join('\n')}
 */
?>
<!-- wp:group {"layout":{"type":"constrained"}} -->
<div class="wp-block-group">
	<?php // Intro. ?>
	<!-- wp:heading -->
	<h2 class="wp-block-heading">${t(title)}</h2>
	<!-- /wp:heading -->
	<!-- wp:paragraph -->
	<p>${t('Replace this text with your own.')}</p>
	<!-- /wp:paragraph -->
	<?php // Actions. ?>
	<!-- wp:buttons -->
	<div class="wp-block-buttons">
		<!-- wp:button -->
		<div class="wp-block-button"><a class="wp-block-button__link wp-element-button">${t('Learn more')}</a></div>
		<!-- /wp:button -->
	</div>
	<!-- /wp:buttons -->
</div>
<!-- /wp:group -->
`
}

/**
 * @throws Error when the name has no usable characters, or the text domain, a category
 *   or a block type is not a valid slug.
 */
export function generatePattern(options: GeneratePatternOptions): GenerateResult {
  const { name, textDomain, inserter = true } = options
  const categories = options.categories?.length ? options.categories : ['featured']
  const blockTypes = options.blockTypes ?? []

  const slug = slugify(name)
  if (!slug) throw new Error('Pattern name must contain letters or numbers')
  if (!TEXT_DOMAIN.test(textDomain)) {
    throw new Error(`Text domain "${textDomain}" may only contain letters, numbers, - and _`)
  }
  for (const category of categories) {
    if (!CATEGORY.test(category)) {
      throw new Error(
        `Category "${category}" is not a category slug (lowercase letters, numbers, - and _)`
      )
    }
  }
  for (const blockType of blockTypes) {
    if (!BLOCK_TYPE.test(blockType)) {
      throw new Error(`Block type "${blockType}" is not a block name such as core/post-content`)
    }
  }

  const title = toTitle(slug)
  const content = generatePatternPHP({ title, slug, textDomain, categories, blockTypes, inserter })

  return {
    files: [{ path: `patterns/${slug}.php`, content }],
    messages: [
      `Pattern: patterns/${slug}.php`,
      `Slug: ${textDomain}/${slug}`,
      `Categories: ${categories.join(', ')}`,
      ...(blockTypes.length > 0 ? [`Block Types: ${blockTypes.join(', ')}`] : []),
      ...(inserter ? [] : ['Hidden from the inserter (Inserter: no)']),
      `Next: Use in templates with <!-- wp:pattern {"slug":"${textDomain}/${slug}"} /-->`,
    ],
  }
}
