import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { patchViteConfig } from '../commands/design-system'
import { UNO_CONFIG } from '../design-system-files'

const templates = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates')

describe('design-system:setup vite.config.ts', () => {
  it.each(['basic-theme', 'advanced-theme', 'store-theme'])(
    'turns the framework on in the %s config',
    (theme) => {
      const config = readFileSync(path.join(templates, theme, 'vite.config.ts'), 'utf8')
      const tailwind = patchViteConfig(config, 'tailwind')
      expect(tailwind).toMatch(
        /strataWP\(\{\s+designSystem: \{\s+enabled: true,\s+framework: 'tailwind'/
      )
      expect(tailwind).not.toContain('UnoCSS')

      const uno = patchViteConfig(config, 'unocss')
      expect(uno).toContain("framework: 'unocss'")
      expect(uno).toContain("import UnoCSS from '@unocss/vite'")
      expect(uno?.match(/UnoCSS\(\)/g)).toHaveLength(1)
    }
  )

  it('handles strataWP() without options', () => {
    expect(patchViteConfig('export default { plugins: [strataWP()] }', 'tailwind')).toContain(
      "framework: 'tailwind'"
    )
  })

  it('changes nothing the second time', () => {
    const once = patchViteConfig('export default { plugins: [strataWP()] }', 'unocss')!
    expect(patchViteConfig(once, 'unocss')).toBe(once)
  })

  it('returns null when it cannot tell where the options go', () => {
    expect(patchViteConfig('export default { plugins: [] }', 'tailwind')).toBeNull()
    expect(
      patchViteConfig("strataWP({ designSystem: { framework: 'unocss' } })", 'tailwind')
    ).toBeNull()
  })

  it('lets UnoCSS read templates, parts, patterns and PHP', () => {
    for (const glob of ['templates/**/*.html', 'parts/**/*.html', 'patterns/**/*.php']) {
      expect(UNO_CONFIG).toContain(glob)
    }
  })
})
