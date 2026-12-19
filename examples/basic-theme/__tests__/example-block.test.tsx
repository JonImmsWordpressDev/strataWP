/**
 * Block unit tests
 *
 * Run with `pnpm test`. vitest.config.ts sets up happy-dom, the jest-dom matchers and the
 * WordPress mocks from @stratawp/testing. This file checks every block's block.json; each
 * block's edit component is tested in its own file next to this one (hero.test.tsx,
 * feature-card.test.tsx), with the editor stand-ins from wordpress-stubs.tsx.
 */

import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'

const blocksDir = join(__dirname, '..', 'src', 'blocks')
const blocks = readdirSync(blocksDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(blocksDir, entry.name, 'block.json')))
  .map((entry) => ({
    dir: join(blocksDir, entry.name),
    meta: JSON.parse(readFileSync(join(blocksDir, entry.name, 'block.json'), 'utf8')),
  }))

describe('block.json', () => {
  it('finds the theme blocks', () => {
    expect(blocks.length).toBeGreaterThan(0)
  })

  for (const { dir, meta } of blocks) {
    describe(meta.name, () => {
      it('uses apiVersion 3 and a namespaced name', () => {
        expect(meta.apiVersion).toBe(3)
        expect(meta.name).toMatch(/^[a-z0-9-]+\/[a-z0-9-]+$/)
      })

      it('renders on the server or has a save component', () => {
        const render = typeof meta.render === 'string' ? meta.render.replace(/^file:\.\//, '') : ''
        const hasRender = render !== '' && existsSync(join(dir, render))
        const hasSave = ['save.tsx', 'save.jsx', 'save.js'].some((f) => existsSync(join(dir, f)))
        expect(hasRender || hasSave).toBe(true)
      })
    })
  }
})
