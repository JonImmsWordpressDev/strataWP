/**
 * Pure template generator core.
 * No process.exit, console.*, ora, fs, or process.cwd() calls.
 */
import { generateTemplateHTML } from '../utils/templates'
import { setNamedEntry } from '../utils/theme-json-edit'
import { slugify, toTitle } from '../utils/validation'
import type { GeneratedFile, GenerateResult } from './types'

export type TemplateType = 'page' | 'single' | 'archive' | '404' | 'home' | 'search' | 'custom'

export interface GenerateTemplateOptions {
  name: string
  type: TemplateType
  description?: string
  /**
   * Current contents of the theme's theme.json. When given, a template that
   * editors choose also gets a `customTemplates` entry in the result.
   */
  themeJson?: string
}

/** Template types an editor can choose for one post or page, and for which post types. */
const CHOOSABLE: Partial<Record<TemplateType, string[]>> = {
  page: ['page'],
  single: ['post'],
  custom: ['page', 'post'],
}

/**
 * Names in WordPress's template hierarchy. WordPress picks these by itself, so
 * they are not offered in the editor's Template panel.
 */
const HIERARCHY =
  /^(404|archive|attachment|author|category|date|embed|front-page|home|index|page|privacy-policy|search|single|singular|tag|taxonomy)$|^(archive|author|category|page|single|tag|taxonomy)-/

/** Names WordPress completes with a post type or taxonomy key, which may hold underscores. */
const KEYED = /^(single|archive|taxonomy)-/

/**
 * The template's file name without `.html`. WordPress looks for
 * `single-{post_type}`, `archive-{post_type}` and `taxonomy-{taxonomy}` with the
 * key exactly as registered, so those keep the underscores typed after the prefix.
 */
export function templateSlug(name: string): string {
  const kept = slugify(name, { keepUnderscores: true })
  return KEYED.test(kept) ? kept : slugify(name)
}

export function generateTemplate(options: GenerateTemplateOptions): GenerateResult {
  const { name, type, description, themeJson } = options

  const slug = templateSlug(name)
  const files: GeneratedFile[] = [
    { path: `templates/${slug}.html`, content: generateTemplateHTML(type) },
  ]
  const messages = [
    `Template: templates/${slug}.html`,
    `Type: ${type}`,
    ...(description ? [`Description: ${description}`] : []),
  ]

  const postTypes = CHOOSABLE[type]
  if (postTypes && !HIERARCHY.test(slug)) {
    const entry = { name: slug, title: toTitle(name), postTypes }
    if (themeJson === undefined) {
      messages.push(
        `No theme.json found: add ${JSON.stringify(entry)} to its customTemplates so editors can choose the template`
      )
    } else {
      files.push({
        path: 'theme.json',
        content: setNamedEntry(themeJson, 'customTemplates', entry),
      })
      messages.push(
        "Registered in theme.json customTemplates: choose it in the editor's Template panel"
      )
    }
  }

  messages.push(`Next: Edit templates/${slug}.html to add your custom blocks and content`)

  return { files, messages }
}
