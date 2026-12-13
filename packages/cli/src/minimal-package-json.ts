/**
 * package.json for the minimal template. Lives outside create.ts (which runs
 * its CLI on import) so it can be tested.
 */
export interface MinimalPackageConfig {
  slug: string
  description: string
  author: string
  template: string
  typescript?: boolean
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
    author: config.author,
    license: 'GPL-3.0-or-later',
    type: 'module',
    scripts: {
      dev: 'vite',
      build: 'vite build',
      preview: 'vite preview',
    },
    dependencies: {
      '@wordpress/block-editor': '^12.19.0',
      '@wordpress/blocks': '^12.28.0',
      '@wordpress/components': '^27.0.0',
      '@wordpress/element': '^5.28.0',
      '@wordpress/i18n': '^4.51.0',
    },
    devDependencies: {
      // Pinned to what this CLI release was built against. A hardcoded 0.x
      // caret range would resolve to an older plugin that builds no blocks
      // into dist/blocks.
      '@stratawp/cli': `^${cliVersion}`,
      '@stratawp/vite-plugin': templateDependencies['@stratawp/vite-plugin'] ?? 'latest',
      '@vitejs/plugin-react': '^4.2.1',
      vite: '^5.0.10',
      typescript: config.typescript ? '^5.3.3' : undefined,
    } as Record<string, string | undefined>,
    stratawp: {
      createdWith: cliVersion,
      template: config.template,
      createdAt: new Date().toISOString(),
    },
  }
}
