import { describe, it, expect } from 'vitest'
import { validateThemeSlug } from '../validation.js'

describe('validateThemeSlug', () => {
  it('accepts lowercase hyphenated slugs, digits after the first letter', () => {
    expect(validateThemeSlug('my-theme')).toEqual({ valid: true })
    expect(validateThemeSlug('studio-2025')).toEqual({ valid: true })
  })

  it('rejects a slug starting with a digit (invalid PHP function prefix)', () => {
    const result = validateThemeSlug('2025-studio')
    expect(result.valid).toBe(false)
    expect(result.error).toMatch(/start with a letter/)
  })

  it('rejects characters outside lowercase letters, digits and hyphens', () => {
    expect(validateThemeSlug('my_theme').valid).toBe(false)
    expect(validateThemeSlug('my.theme').valid).toBe(false)
    expect(validateThemeSlug('-theme').valid).toBe(false)
  })

  it('keeps the npm-name error for names npm rejects', () => {
    const result = validateThemeSlug('My Theme')
    expect(result.valid).toBe(false)
    expect(result.error).toBeTruthy()
  })
})
