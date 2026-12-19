/**
 * Small DOM stand-ins for the WordPress editor components the theme's blocks use.
 *
 * @stratawp/testing mocks these to render nothing, which is enough to mount a component but
 * not to see its controls or markup. The block tests swap these in with vi.mock so each
 * control renders as a plain, labelled element the tests can read and change, and
 * registerBlockType is a spy so a test can check what a block's index registers.
 */

import type { ElementType, ReactNode } from 'react'
import { vi } from 'vitest'

export const blocks = {
  registerBlockType: vi.fn(),
}

type RichTextProps = {
  tagName?: ElementType
  className?: string
  value?: string
  placeholder?: string
  onChange: (value: string) => void
}

export const blockEditor = {
  useBlockProps: (props: Record<string, unknown> = {}) => props,
  InspectorControls: ({ children }: { children: ReactNode }) => (
    <aside data-testid="inspector">{children}</aside>
  ),
  RichText: ({ tagName: Tag = 'div', className, value, placeholder, onChange }: RichTextProps) => (
    <Tag
      className={className}
      role="textbox"
      aria-label={placeholder}
      contentEditable
      suppressContentEditableWarning
      onInput={(event: { currentTarget: HTMLElement }) =>
        onChange(event.currentTarget.textContent ?? '')
      }
    >
      {value}
    </Tag>
  ),
  MediaUpload: ({
    onSelect,
    render,
  }: {
    onSelect: (media: { url: string }) => void
    render: (args: { open: () => void }) => ReactNode
  }) => <>{render({ open: () => onSelect({ url: 'https://example.test/background.jpg' }) })}</>,
}

export const components = {
  PanelBody: ({ title, children }: { title?: string; children: ReactNode }) => (
    <fieldset>
      <legend>{title}</legend>
      {children}
    </fieldset>
  ),
  Button: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
  TextControl: ({
    label,
    value,
    onChange,
  }: {
    label: string
    value: string
    onChange: (value: string) => void
  }) => (
    <input aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
  ),
  RangeControl: ({
    label,
    value,
    min,
    max,
    step,
    onChange,
  }: {
    label: string
    value?: number
    min?: number
    max?: number
    step?: number
    onChange: (value?: number) => void
  }) => (
    <input
      type="range"
      aria-label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  ),
  ColorPicker: ({
    color,
    onChangeComplete,
  }: {
    color?: string
    onChangeComplete: (color: { hex: string }) => void
  }) => (
    <input
      aria-label="Color"
      value={color}
      onChange={(event) => onChangeComplete({ hex: event.target.value })}
    />
  ),
}
