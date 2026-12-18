import { designSystemDevDependencies } from './design-system-files.js'
import { authorOrPlaceholder } from './utils/author.js'

/**
 * package.json for the minimal template. Lives outside create.ts (which runs
 * its CLI on import) so it can be tested.
 */
export interface MinimalPackageConfig {
  slug: string
  description: string
  author: string
  template: string
  /** vanilla, tailwind or unocss; a framework adds its build dependencies. */
  cssFramework?: string
}

export interface MinimalPackageVersions {
  /** This CLI's version; the theme pins `^cliVersion`. */
  cliVersion: string
  /** The CLI's `templateDependencies` (npm ranges for workspace packages). */
  templateDependencies: Record<string, string>
}

export function buildMinimalPackageJson(
  config: MinimalPackageConfig,
  { cliVersion, templateDependencies }: MinimalPackageVersions
) {
  return {
    name: config.slug,
    version: '1.0.0',
    description: config.description,
    author: authorOrPlaceholder(config.author),
    license: 'GPL-3.0-or-later',
    type: 'module',
    scripts: {
      dev: 'vite',
      build: 'vite build',
      preview: 'vite preview',
    },
    dependencies: {
      '@wordpress/block-editor': '^20.3.0',
      '@wordpress/blocks': '^17.4.0',
      '@wordpress/components': '^45.2.0',
      '@wordpress/element': '^10.4.0',
      '@wordpress/i18n': '^7.4.0',
    },
    devDependencies: {
      // Pinned to what this CLI release was built against. A hardcoded 0.x
      // caret range would resolve to an older plugin that builds no blocks
      // into dist/blocks.
      '@stratawp/cli': `^${cliVersion}`,
      '@stratawp/vite-plugin': templateDependencies['@stratawp/vite-plugin'] ?? 'latest',
      '@vitejs/plugin-react': '^4.7.0',
      vite: '^7.3.0',
      typescript: '^5.3.3',
      ...(config.cssFramework === 'tailwind' || config.cssFramework === 'unocss'
        ? designSystemDevDependencies(config.cssFramework)
        : {}),
    } as Record<string, string>,
    stratawp: {
      createdWith: cliVersion,
      template: config.template,
      createdAt: new Date().toISOString(),
    },
  }
}
