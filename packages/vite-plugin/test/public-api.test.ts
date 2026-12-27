/**
 * The package's public API (#286): what it exports, that the API page in
 * docs/api/vite-plugin.md names every export, and that the deprecated exports
 * warn once and still work.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as api from '../src/index'
import { resetDeprecationWarnings } from '../src/utils/deprecate'

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')

const VALUES = [
  'LOCAL_DEV_ORIGIN',
  'generateBlockAttributeTypes',
  'generateBlockTypesBundle',
  'resolveDevServerUrl',
  'strataWP',
  'strataWPAssets',
  'strataWPBlocks',
  'strataWPDesignSystem',
  'strataWPHotFile',
  'strataWPPerformance',
  'strataWPPhpHmr',
  'strataWPTailwindPreset',
  'strataWPTokenSource',
  'strataWPTokens',
  'strataWPUnoPreset',
  'themeJsonToTokens',
  'tokensToCss',
]

const TYPES = [
  'AssetOptions',
  'BlockAttributeSchema',
  'BlockJsonInput',
  'BlockMetadata',
  'BlockOptions',
  'CriticalCSSOptions',
  'DesignSystemOptions',
  'DesignTokens',
  'DevServerOptions',
  'GeneratedBlockTypes',
  'ImageOptions',
  'LazyLoadingOptions',
  'ManifestEntry',
  'ManifestOptions',
  'PerformanceBudgets',
  'PerformanceOptions',
  'PhpHmrOptions',
  'PreloadOptions',
  'StrataWPPluginOptions',
  'TokensOptions',
  'UpdateNotificationOptions',
  'WordPressManifest',
]

/** Type names src/index.ts exports: all of types.ts, plus its `export type { ... }` lists. */
function exportedTypeNames(): string[] {
  const index = read('../src/index.ts')
  expect(index).toContain("export * from './types'")
  const fromTypes = [...read('../src/types.ts').matchAll(/^export (?:interface|type) (\w+)/gm)].map(
    (m) => m[1]
  )
  const listed = [...index.matchAll(/^export type \{([^}]*)\}/gm)].flatMap((m) =>
    m[1]
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean)
  )
  return [...fromTypes, ...listed].sort()
}

const DEPRECATED = [
  'strataWPBlocks',
  'strataWPPhpHmr',
  'strataWPAssets',
  'strataWPDesignSystem',
  'strataWPPerformance',
  'strataWPTokens',
  'strataWPHotFile',
  'strataWPTokenSource',
  'resolveDevServerUrl',
] as const

describe('public API', () => {
  it('exports exactly the documented values', () => {
    expect(Object.keys(api).sort()).toEqual(VALUES)
  })

  it('exports exactly the documented types', () => {
    expect(exportedTypeNames()).toEqual(TYPES)
  })

  it('docs/api/vite-plugin.md names every export', () => {
    const page = read('../../../docs/api/vite-plugin.md')
    for (const name of [...VALUES, ...TYPES]) {
      expect(page, name).toMatch(new RegExp(`\`${name}[\`(]`))
    }
  })
})

describe('deprecated exports', () => {
  let emitWarning: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    resetDeprecationWarnings()
    emitWarning = vi.spyOn(process, 'emitWarning').mockImplementation(() => {})
  })

  afterEach(() => {
    emitWarning.mockRestore()
  })

  const call = (name: (typeof DEPRECATED)[number]) => {
    switch (name) {
      case 'strataWPTokenSource':
        return api.strataWPTokenSource({ dir: 'tokens', themeJson: 'theme.json' })
      case 'resolveDevServerUrl':
        return api.resolveDevServerUrl({ port: 3000 })
      default:
        return api[name]()
    }
  }

  it.each(DEPRECATED)('%s warns once and still works', (name) => {
    const first = call(name)
    call(name)
    expect(first).toBeTruthy()
    expect(emitWarning).toHaveBeenCalledTimes(1)
    const [message, options] = emitWarning.mock.calls[0] as [string, { type: string; code: string }]
    expect(message).toContain(`${name} is deprecated`)
    expect(options).toEqual({
      type: 'DeprecationWarning',
      code: 'STRATAWP_VITE_PLUGIN_DEPRECATED',
    })
  })

  it('resolveDevServerUrl still returns the URL', () => {
    expect(api.resolveDevServerUrl({ port: 3000 })).toBe('http://localhost:3000')
  })

  it('strataWP() adds the same plugins without a warning', () => {
    const names = api
      .strataWP({
        tokens: { source: true },
        designSystem: { enabled: true, framework: 'tailwind' },
      })
      .map((plugin) => plugin.name)
    expect(names).toEqual(expect.arrayContaining(['stratawp', 'stratawp:tokens']))
    expect(emitWarning).not.toHaveBeenCalled()
  })
})
