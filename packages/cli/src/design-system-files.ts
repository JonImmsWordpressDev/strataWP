/**
 * Design system (Tailwind / UnoCSS) packages and config files, shared by
 * `stratawp design-system:setup` and the minimal template scaffold.
 */
export type DesignSystemFramework = 'tailwind' | 'unocss'

// Tailwind 4 moved its PostCSS plugin to @tailwindcss/postcss; pin the major so
// a future release cannot change the setup under the theme.
export const TAILWIND_PACKAGES = [
  'tailwindcss@^4.1.0',
  '@tailwindcss/postcss@^4.1.0',
  'postcss@^8.4.0',
]

export const UNOCSS_PACKAGES = ['unocss@^66.0.0', '@unocss/vite@^66.0.0']

export const POSTCSS_CONFIG = `export default {
  plugins: {
    '@tailwindcss/postcss': {},
  },
}
`

export const TAILWIND_CONFIG = `import { strataWPTailwindPreset } from '@stratawp/vite-plugin'

export default {
  presets: [strataWPTailwindPreset],
  theme: {
    extend: {
      // Add your custom theme extensions here
    },
  },
}
`

export const UNO_CONFIG = `import { defineConfig, presetWind3 } from 'unocss'
import { strataWPUnoPreset } from '@stratawp/vite-plugin'

export default defineConfig({
  presets: [
    presetWind3(),
    strataWPUnoPreset,
  ],
  // Classes used only in block markup and PHP: Vite never loads these files,
  // so UnoCSS has to read them from disk.
  content: {
    filesystem: [
      'templates/**/*.html',
      'parts/**/*.html',
      'patterns/**/*.php',
      'src/**/*.{php,ts,tsx}',
    ],
  },
  theme: {
    // Add your custom theme here
  },
})
`

/** `name@range` specs for the framework's dev dependencies. */
export function designSystemPackages(framework: DesignSystemFramework): string[] {
  return framework === 'tailwind' ? TAILWIND_PACKAGES : UNOCSS_PACKAGES
}

/** The framework's dev dependencies as a package.json map. */
export function designSystemDevDependencies(
  framework: DesignSystemFramework
): Record<string, string> {
  return Object.fromEntries(
    designSystemPackages(framework).map((spec) => {
      const at = spec.lastIndexOf('@')
      return [spec.slice(0, at), spec.slice(at + 1)]
    })
  )
}

/** Config files to write at the theme root, keyed by file name. */
export function designSystemConfigFiles(framework: DesignSystemFramework): Record<string, string> {
  return framework === 'tailwind'
    ? { 'tailwind.config.js': TAILWIND_CONFIG, 'postcss.config.mjs': POSTCSS_CONFIG }
    : { 'uno.config.ts': UNO_CONFIG }
}

export const TAILWIND_CSS_ENTRY = `/**
 * Tailwind CSS entry
 */
@import 'tailwindcss';
@config '../../tailwind.config.js';
`

/**
 * What a scaffolded theme's src/js/main.ts imports to load the framework's
 * CSS, and any CSS entry file it needs (path relative to the theme root).
 */
export function designSystemEntry(framework: DesignSystemFramework): {
  importLine: string
  files: Record<string, string>
} {
  return framework === 'tailwind'
    ? {
        importLine: "import '../css/design-system.css'",
        files: { 'src/css/design-system.css': TAILWIND_CSS_ENTRY },
      }
    : { importLine: "import 'virtual:uno.css'", files: {} }
}
