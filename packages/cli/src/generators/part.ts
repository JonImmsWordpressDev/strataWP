/**
 * Pure template-part generator core.
 * No process.exit, console.*, ora, fs, or process.cwd() calls.
 */
import { generatePartHTML } from '../utils/templates'
import { setNamedEntry } from '../utils/theme-json-edit'
import { slugify, toTitle } from '../utils/validation'
import type { GeneratedFile, GenerateResult } from './types'

export type PartType = 'header' | 'footer' | 'sidebar' | 'content' | 'custom'

/** Template part areas WordPress knows about. */
export type PartArea = 'header' | 'footer' | 'uncategorized'

export interface GeneratePartOptions {
  name: string
  type: PartType
  /**
   * Current contents of the theme's theme.json. When given, the result also
   * carries an updated theme.json that registers the part in `templateParts`.
   */
  themeJson?: string
}

export interface TemplatePartEntry {
  name: string
  title: string
  area: PartArea
}

/** The `templateParts` area for a part type: header, footer, or uncategorized. */
export function partAreaForType(type: PartType): PartArea {
  if (type === 'header' || type === 'footer') {
    return type
  }
  return 'uncategorized'
}

/**
 * Add a part to theme.json `templateParts`, or replace the entry with the same
 * name in place. Only the `templateParts` value is rewritten: the rest of the file keeps
 * its exact text, and the new value uses the file's indentation.
 *
 * @throws Error when theme.json is not a JSON object.
 */
export function registerTemplatePart(themeJson: string, entry: TemplatePartEntry): string {
  const { area, name, title } = entry
  return setNamedEntry(themeJson, 'templateParts', { area, name, title })
}

export function generatePart(options: GeneratePartOptions): GenerateResult {
  const { name, type, themeJson } = options

  const slug = slugify(name)
  const entry: TemplatePartEntry = { name: slug, title: toTitle(name), area: partAreaForType(type) }

  const files: GeneratedFile[] = [{ path: `parts/${slug}.html`, content: generatePartHTML(type) }]
  const messages = [`Part: parts/${slug}.html`, `Type: ${type}`, `Area: ${entry.area}`]

  if (themeJson === undefined) {
    messages.push(
      `No theme.json found: add ${JSON.stringify(entry)} to its templateParts to register the part`
    )
  } else {
    files.push({ path: 'theme.json', content: registerTemplatePart(themeJson, entry) })
    messages.push('Registered in theme.json templateParts')
  }

  messages.push(`Next: Use in templates with <!-- wp:template-part {"slug":"${slug}"} /-->`)

  return { files, messages }
}
