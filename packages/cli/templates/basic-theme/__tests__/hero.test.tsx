import { describe, it, expect, beforeAll, vi } from 'vitest'
import { fireEvent, renderBlockEdit, setupCustomMatchers } from '@stratawp/testing/vitest'
import { registerBlockType } from '@wordpress/blocks'
import metadata from '../src/blocks/hero/block.json'
import Edit from '../src/blocks/hero/edit'
import '../src/blocks/hero/index'

vi.mock('@wordpress/blocks', async () => (await import('./wordpress-stubs')).blocks)
vi.mock('@wordpress/block-editor', async () => (await import('./wordpress-stubs')).blockEditor)
vi.mock('@wordpress/components', async () => (await import('./wordpress-stubs')).components)

beforeAll(() => {
  setupCustomMatchers()
})

const attributes = {
  title: 'Hello',
  description: 'A short pitch',
  buttonText: 'Start',
  buttonUrl: '#',
  overlayOpacity: 0.5,
}

describe('strata-basic/hero', () => {
  it('registers its block.json metadata as a dynamic block', () => {
    const call = vi
      .mocked(registerBlockType)
      .mock.calls.find(([config]: unknown[]) => config === metadata)
    expect(call).toBeDefined()
    const settings = call![1] as unknown as { edit: unknown; save: () => unknown }
    expect(settings.edit).toBe(Edit)
    expect(settings.save()).toBeNull()
  })

  it('renders its title, description and button text', () => {
    const { container } = renderBlockEdit(Edit, { attributes })

    expect(container.querySelector('.wp-block-strata-basic-hero')).not.toBeNull()
    expect(container.querySelector('h1.hero-title')).toHaveTextContent('Hello')
    expect(container.querySelector('p.hero-description')).toHaveTextContent('A short pitch')
    expect(container.querySelector('span.hero-button')).toHaveTextContent('Start')
  })

  it('saves edited text to the matching attribute', () => {
    const setAttributes = vi.fn()
    const { getByLabelText } = renderBlockEdit(Edit, { attributes, setAttributes })

    fireEvent.input(getByLabelText('Hero Title...'), { target: { textContent: 'New title' } })
    fireEvent.input(getByLabelText('Hero description...'), { target: { textContent: 'New text' } })
    fireEvent.input(getByLabelText('Button text...'), { target: { textContent: 'Go' } })

    expect(setAttributes).toHaveBeenCalledWith({ title: 'New title' })
    expect(setAttributes).toHaveBeenCalledWith({ description: 'New text' })
    expect(setAttributes).toHaveBeenCalledWith({ buttonText: 'Go' })
  })

  it('without a background, offers to set one and hides the overlay controls', () => {
    const setAttributes = vi.fn()
    const { container, getByRole, queryByLabelText, queryByRole } = renderBlockEdit(Edit, {
      attributes,
      setAttributes,
    })

    expect(container.querySelector('.hero-overlay')).toBeNull()
    expect(queryByLabelText('Overlay Opacity')).toBeNull()
    expect(queryByRole('button', { name: 'Remove Background' })).toBeNull()

    fireEvent.click(getByRole('button', { name: 'Set Background' }))
    expect(setAttributes).toHaveBeenCalledWith({
      backgroundImage: 'https://example.test/background.jpg',
    })
  })

  it('with a background, shows it with the overlay and its controls', () => {
    const setAttributes = vi.fn()
    const { container, getByLabelText, getByRole } = renderBlockEdit(Edit, {
      attributes: {
        ...attributes,
        backgroundImage: 'https://example.test/bg.jpg',
        overlayOpacity: 0.3,
      },
      setAttributes,
    })

    const block = container.querySelector('.wp-block-strata-basic-hero') as HTMLElement
    expect(block.style.backgroundImage).toContain('https://example.test/bg.jpg')
    expect((container.querySelector('.hero-overlay') as HTMLElement).style.opacity).toBe('0.3')
    expect(getByRole('button', { name: 'Change Background' })).toBeInTheDocument()

    fireEvent.change(getByLabelText('Overlay Opacity'), { target: { value: '0.8' } })
    expect(setAttributes).toHaveBeenCalledWith({ overlayOpacity: 0.8 })

    fireEvent.click(getByRole('button', { name: 'Remove Background' }))
    expect(setAttributes).toHaveBeenCalledWith({ backgroundImage: undefined })
  })
})
