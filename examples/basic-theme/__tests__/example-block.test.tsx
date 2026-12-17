/**
 * Block unit tests
 *
 * Run with `pnpm test`. vitest.config.ts sets up happy-dom, the jest-dom matchers and the
 * WordPress mocks from @stratawp/testing. Add a test file per block next to this one.
 */

import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, beforeAll, vi } from 'vitest'
import {
  fireEvent,
  renderBlockEdit,
  renderBlockSave,
  setupCustomMatchers,
} from '@stratawp/testing/vitest'

beforeAll(() => {
  setupCustomMatchers()
})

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

describe('edit and save components', () => {
  it('renders an edit component with its attributes', () => {
    const Edit = ({ attributes }: { attributes: { content?: string } }) => (
      <div className="wp-block-strata-basic-example">
        <p>{attributes.content || 'Enter content...'}</p>
      </div>
    )

    const { getByText } = renderBlockEdit(Edit, { attributes: { content: 'Test content' } })

    expect(getByText('Test content')).toBeInTheDocument()
  })

  it('calls setAttributes when the content changes', () => {
    const setAttributes = vi.fn()
    const Edit = ({
      attributes,
      setAttributes: set,
    }: {
      attributes: { content: string }
      setAttributes: (next: { content: string }) => void
    }) => <input value={attributes.content} onChange={(e) => set({ content: e.target.value })} />

    const { getByRole } = renderBlockEdit(Edit, { attributes: { content: 'Test' }, setAttributes })
    fireEvent.change(getByRole('textbox'), { target: { value: 'Test content' } })

    expect(setAttributes).toHaveBeenCalledWith({ content: 'Test content' })
  })

  it('gives saved markup the block class', () => {
    const Save = ({ attributes }: { attributes: { content: string } }) => (
      <div className="wp-block-strata-basic-example">{attributes.content}</div>
    )

    const { container } = renderBlockSave(Save, { attributes: { content: 'Test' } })

    expect(container.firstChild as HTMLElement).toHaveBlockClass('strata-basic/example')
  })
})
