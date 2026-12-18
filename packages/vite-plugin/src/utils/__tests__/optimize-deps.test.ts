import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Plugin, UserConfig } from 'vite'
import { strataWP } from '../../index'
import { WORDPRESS_OPTIMIZE_DEPS, resolvableDependencies } from '../optimize-deps'

function install(dir: string, name: string) {
  const pkgDir = path.join(dir, 'node_modules', name)
  fs.mkdirSync(pkgDir, { recursive: true })
  fs.writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify({ name }))
}

/** The optimizeDeps.include the core plugin's config hook returns for a theme at `root`. */
function includeFor(root: string): string[] | undefined {
  const core = strataWP({ phpHmr: { enabled: false } }).find((p) => p.name === 'stratawp') as Plugin
  const hook = core.config as (config: UserConfig, env: unknown) => UserConfig
  return hook({ root }, { command: 'serve', mode: 'development' }).optimizeDeps?.include
}

describe('optimizeDeps.include', () => {
  let root: string

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-optimize-deps-'))
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('lists only the WordPress packages the theme installs', () => {
    // What the bundled templates install: no @wordpress/data.
    for (const name of [
      '@wordpress/block-editor',
      '@wordpress/blocks',
      '@wordpress/components',
      '@wordpress/element',
      '@wordpress/i18n',
    ]) {
      install(root, name)
    }
    const include = includeFor(root)
    expect(include).not.toContain('@wordpress/data')
    expect(include).toEqual([
      '@wordpress/blocks',
      '@wordpress/block-editor',
      '@wordpress/components',
      '@wordpress/element',
      '@wordpress/i18n',
    ])
  })

  it('lists nothing when the theme installs none of them', () => {
    expect(includeFor(root)).toEqual([])
  })

  it('finds packages installed in a folder above the theme', () => {
    install(root, '@wordpress/data')
    const theme = path.join(root, 'themes', 'acme')
    fs.mkdirSync(theme, { recursive: true })
    expect(resolvableDependencies(theme, WORDPRESS_OPTIMIZE_DEPS)).toEqual(['@wordpress/data'])
  })
})
