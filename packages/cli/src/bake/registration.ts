import type { PartArea } from '../generators/part'

export { registerTemplatePart } from '../generators/part'
export { registerCustomTemplate } from '../utils/theme-json-edit'

const HIERARCHY_SLUGS = new Set([
  'index',
  'home',
  'front-page',
  'singular',
  'single',
  'page',
  'archive',
  'author',
  'category',
  'tag',
  'taxonomy',
  'date',
  'search',
  '404',
  'attachment',
  'privacy-policy',
  'embed',
])
const HIERARCHY_PREFIXES = [
  'single-',
  'page-',
  'archive-',
  'author-',
  'category-',
  'tag-',
  'taxonomy-',
]

/** True when WordPress's template hierarchy picks this slug without registration. */
export function isHierarchySlug(slug: string): boolean {
  return HIERARCHY_SLUGS.has(slug) || HIERARCHY_PREFIXES.some((prefix) => slug.startsWith(prefix))
}

/** The `templateParts` area for a remote area: header and footer pass through. */
export function partArea(area: string | null): PartArea {
  return area === 'header' || area === 'footer' ? area : 'uncategorized'
}
