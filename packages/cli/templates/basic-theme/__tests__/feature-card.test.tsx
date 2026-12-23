import { describe, it, expect, beforeAll, vi } from 'vitest'
import { fireEvent, renderBlockEdit, setupCustomMatchers } from '@stratawp/testing/vitest'
import { registerBlockType } from '@wordpress/blocks'
import metadata from '../src/blocks/feature-card/block.json'
import Edit from '../src/blocks/feature-card/edit'
import '../src/blocks/feature-card/index'

vi.mock('@wordpress/blocks', async () => (await import('./wordpress-stubs')).blocks)
vi.mock('@wordpress/block-editor', async () => (await import('./wordpress-stubs')).blockEditor)
vi.mock('@wordpress/components', async () => (await import('./wordpress-stubs')).components)

beforeAll(() => {
  setupCustomMatchers()
})

const attributes = {
  title: 'Fast',
  description: 'Builds in seconds',
  icon: '⚡',
  iconBackgroundColor: '#3b82f6',
}

describe('strata-basic/feature-card', () => {
  it('registers its block.json metadata as a dynamic block', () => {
    const call = vi
      .mocked(registerBlockType)
      .mock.calls.find(([config]: unknown[]) => config === metadata)
    expect(call).toBeDefined()
    const settings = call![1] as unknown as { edit: unknown; save: () => unknown }
    expect(settings.edit).toBe(Edit)
    expect(settings.save()).toBeNull()
  })

  it('renders its icon, title and description', () => {
    const { container } = renderBlockEdit(Edit, { attributes })

    expect(container.querySelector('.wp-block-strata-basic-feature-card')).not.toBeNull()
    const icon = container.querySelector('.feature-icon') as HTMLElement
    expect(icon.style.backgroundColor).toBe('#3b82f6')
    expect(icon.querySelector('.feature-icon-content')).toHaveTextContent('⚡')
    expect(container.querySelector('h3.feature-title')).toHaveTextContent('Fast')
    expect(container.querySelector('p.feature-description')).toHaveTextContent('Builds in seconds')
  })

  it('saves edited text to the matching attribute', () => {
    const setAttributes = vi.fn()
    const { getByLabelText } = renderBlockEdit(Edit, { attributes, setAttributes })

    fireEvent.input(getByLabelText('Feature title...'), { target: { textContent: 'Faster' } })
    fireEvent.input(getByLabelText('Feature description...'), {
      target: { textContent: 'Even quicker' },
    })

    expect(setAttributes).toHaveBeenCalledWith({ title: 'Faster' })
    expect(setAttributes).toHaveBeenCalledWith({ description: 'Even quicker' })
  })

  it('sets the icon and its background from the inspector', () => {
    const setAttributes = vi.fn()
    const { getByLabelText, getByTestId } = renderBlockEdit(Edit, { attributes, setAttributes })

    expect(getByTestId('inspector')).toHaveTextContent('Icon Settings')

    const iconInput = getByLabelText('Icon (emoji or text)') as HTMLInputElement
    expect(iconInput.value).toBe('⚡')
    fireEvent.change(iconInput, { target: { value: '★' } })
    expect(setAttributes).toHaveBeenCalledWith({ icon: '★' })

    fireEvent.change(getByLabelText('Color'), { target: { value: '#ff0000' } })
    expect(setAttributes).toHaveBeenCalledWith({ iconBackgroundColor: '#ff0000' })
  })
})
