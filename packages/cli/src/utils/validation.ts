/**
 * Validation utilities for CLI commands
 */
import validateNpmPackageName from 'validate-npm-package-name'

// Latin letters that have no decomposed form, spelled as WordPress's remove_accents() spells them.
const LATIN_LETTERS: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  ł: 'l',
  þ: 'th',
}

/**
 * Convert a string to kebab-case slug. Accented letters keep their base
 * letter ("Über uns" becomes "uber-uns"), as sanitize_title() does.
 */
export function slugify(text: string, options: { keepUnderscores?: boolean } = {}): string {
  return text
    .toLowerCase()
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[ßæœøđðłþ]/g, (letter) => LATIN_LETTERS[letter])
    .replace(/[^\w\s-]/g, '')
    .replace(options.keepUnderscores ? /\s+/g : /[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Convert a name or slug to a readable title: "opening-hours" and
 * "opening hours" both become "Opening Hours".
 */
export function toTitle(text: string): string {
  return text
    .trim()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/**
 * Convert a string to PascalCase
 */
export function toPascalCase(text: string): string {
  return text
    .replace(/[-_\s]+(.)?/g, (_, char) => (char ? char.toUpperCase() : ''))
    .replace(/^(.)/, (char) => char.toUpperCase())
}

/**
 * Convert a string to camelCase
 */
export function toCamelCase(text: string): string {
  const pascal = toPascalCase(text)
  return pascal.charAt(0).toLowerCase() + pascal.slice(1)
}

/**
 * Validate a block name
 */
export function validateBlockName(name: string): { valid: boolean; error?: string } {
  if (!name || name.trim().length === 0) {
    return { valid: false, error: 'Block name cannot be empty' }
  }

  const slug = slugify(name)

  if (slug.length === 0) {
    return { valid: false, error: 'Block name must contain valid characters' }
  }

  if (slug.length > 50) {
    return { valid: false, error: 'Block name is too long (max 50 characters)' }
  }

  return { valid: true }
}

/**
 * Validate a component name
 */
export function validateComponentName(name: string): { valid: boolean; error?: string } {
  if (!name || name.trim().length === 0) {
    return { valid: false, error: 'Component name cannot be empty' }
  }

  const pascal = toPascalCase(name)

  if (!/^[A-Z][a-zA-Z0-9]*$/.test(pascal)) {
    return { valid: false, error: 'Component name must be valid PascalCase' }
  }

  if (pascal.length > 50) {
    return { valid: false, error: 'Component name is too long (max 50 characters)' }
  }

  return { valid: true }
}

/**
 * Validate a template name
 */
export function validateTemplateName(name: string): { valid: boolean; error?: string } {
  if (!name || name.trim().length === 0) {
    return { valid: false, error: 'Template name cannot be empty' }
  }

  const slug = slugify(name)

  if (slug.length === 0) {
    return { valid: false, error: 'Template name must contain valid characters' }
  }

  if (slug.length > 50) {
    return { valid: false, error: 'Template name is too long (max 50 characters)' }
  }

  return { valid: true }
}

/**
 * Validate a template part name
 */
export function validatePartName(name: string): { valid: boolean; error?: string } {
  if (!name || name.trim().length === 0) {
    return { valid: false, error: 'Part name cannot be empty' }
  }

  const slug = slugify(name)

  if (slug.length === 0) {
    return { valid: false, error: 'Part name must contain valid characters' }
  }

  if (slug.length > 50) {
    return { valid: false, error: 'Part name is too long (max 50 characters)' }
  }

  return { valid: true }
}

/**
 * Validate a PHP namespace
 */
export function validateNamespace(namespace: string): { valid: boolean; error?: string } {
  if (!namespace || namespace.trim().length === 0) {
    return { valid: false, error: 'Namespace cannot be empty' }
  }

  // PHP namespace format: Vendor\Package\SubPackage
  if (!/^[A-Z][a-zA-Z0-9]*(\\[A-Z][a-zA-Z0-9]*)*$/.test(namespace)) {
    return { valid: false, error: 'Invalid PHP namespace format (e.g., MyTheme\\Components)' }
  }

  return { valid: true }
}

/**
 * Validate a package name for npm
 */
export function validatePackageName(name: string): { valid: boolean; error?: string } {
  const result = validateNpmPackageName(name)

  if (!result.validForNewPackages) {
    const errors = result.errors || []
    return {
      valid: false,
      error: errors[0] || 'Invalid package name',
    }
  }

  return { valid: true }
}

/**
 * Validate a theme slug for create-stratawp. On top of the npm-name rules, the
 * slug must start with a letter and use only lowercase letters, digits and
 * hyphens: it becomes the PHP function prefix in functions.php and the block
 * namespace, and a PHP identifier cannot start with a digit.
 */
export function validateThemeSlug(slug: string): { valid: boolean; error?: string } {
  const npm = validatePackageName(slug)
  if (!npm.valid) {
    return npm
  }

  if (!/^[a-z][a-z0-9-]*$/.test(slug)) {
    return {
      valid: false,
      error:
        'Theme slug must start with a letter and use only lowercase letters, numbers and hyphens (e.g. studio-2025)',
    }
  }

  return { valid: true }
}

/**
 * Validate file path (no traversal)
 */
export function validatePath(path: string): { valid: boolean; error?: string } {
  if (!path || path.trim().length === 0) {
    return { valid: false, error: 'Path cannot be empty' }
  }

  // Check for path traversal attempts
  if (path.includes('..') || path.includes('~')) {
    return { valid: false, error: 'Path contains invalid characters' }
  }

  return { valid: true }
}
