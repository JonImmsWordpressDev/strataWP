import { describe, it, expect } from 'vitest'
import {
  designSystemConfigFiles,
  designSystemDevDependencies,
  designSystemEntry,
} from '../design-system-files'

describe('design system files', () => {
  it('splits scoped package specs into a dependency map', () => {
    expect(designSystemDevDependencies('unocss')).toEqual({
      unocss: '^66.0.0',
      '@unocss/vite': '^66.0.0',
    })
    expect(designSystemDevDependencies('tailwind')['@tailwindcss/postcss']).toBe('^4.1.0')
  })

  it('writes the config file the vite-plugin looks for', () => {
    expect(Object.keys(designSystemConfigFiles('unocss'))).toEqual(['uno.config.ts'])
    expect(Object.keys(designSystemConfigFiles('tailwind'))).toEqual([
      'tailwind.config.js',
      'postcss.config.mjs',
    ])
  })

  it('imports the presets from the vite-plugin entry it exports them from', () => {
    for (const framework of ['unocss', 'tailwind'] as const) {
      for (const content of Object.values(designSystemConfigFiles(framework))) {
        expect(content).not.toContain('@stratawp/vite-plugin/integrations')
      }
    }
    expect(designSystemConfigFiles('unocss')['uno.config.ts']).toContain(
      "import { strataWPUnoPreset } from '@stratawp/vite-plugin'"
    )
  })

  it('loads the framework CSS from main.ts', () => {
    expect(designSystemEntry('unocss')).toEqual({
      importLine: "import 'virtual:uno.css'",
      files: {},
    })
    const tw = designSystemEntry('tailwind')
    expect(tw.importLine).toBe("import '../css/design-system.css'")
    expect(tw.files['src/css/design-system.css']).toContain("@import 'tailwindcss';")
  })
})
