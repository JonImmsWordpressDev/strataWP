import { describe, it, expect } from 'vitest'
import { TAILWIND_PACKAGES, POSTCSS_CONFIG } from '../commands/design-system'

describe('design-system:setup tailwind', () => {
  it('installs a pinned Tailwind 4 with its PostCSS plugin', () => {
    expect(TAILWIND_PACKAGES).toContain('tailwindcss@^4.1.0')
    expect(TAILWIND_PACKAGES).toContain('@tailwindcss/postcss@^4.1.0')
    expect(TAILWIND_PACKAGES.every((pkg) => /@\^\d/.test(pkg))).toBe(true)
  })

  it('writes a PostCSS config that loads @tailwindcss/postcss', () => {
    expect(POSTCSS_CONFIG).toContain("'@tailwindcss/postcss': {}")
  })
})
