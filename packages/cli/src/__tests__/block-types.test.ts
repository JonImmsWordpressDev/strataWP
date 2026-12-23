import { describe, expect, it } from 'vitest'
import path from 'path'
import { fileURLToPath } from 'url'
import { generateBlock } from '../generators/block'

// Loaded by path: the CLI does not depend on the plugin, and tsc keeps to src/.
const pluginSource = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../vite-plugin/src/plugins/block-types.ts'
)

const options = {
  name: 'Pricing Table',
  namespace: 'my-theme',
  category: 'widgets',
  styleFramework: 'none' as const,
}
const files = (extra = {}) =>
  Object.fromEntries(
    generateBlock({ ...options, ...extra }).files.map((f) => [f.path.split('/').pop(), f.content])
  )

describe('block:new attribute types', () => {
  it.each([{}, { static: true }])('types index.tsx with the block attributes (%o)', (extra) => {
    const index = files(extra)['index.tsx']
    expect(index).toContain("import type { PricingTableAttributes } from './block-attributes'")
    expect(index).toContain('metadata as BlockConfiguration<PricingTableAttributes>')
  })

  it('writes the same block-attributes.ts the Vite plugin generates', async () => {
    const { generateBlockAttributeTypes } = await import(pluginSource)
    const block = files()
    expect(block['block-attributes.ts']).toBe(
      generateBlockAttributeTypes(JSON.parse(block['block.json'])).content
    )
  })

  it('writes no types for JavaScript and PHP-only blocks', () => {
    expect(files({ js: true })).not.toHaveProperty('block-attributes.ts')
    expect(files({ phpOnly: true })).not.toHaveProperty('block-attributes.ts')
  })
})
