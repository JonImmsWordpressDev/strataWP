import type { ParityElement, ParityProperty } from './types'

const TYPE: ParityProperty[] = ['font-family', 'font-size', 'font-weight', 'line-height', 'color']
const PADDING: ParityProperty[] = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']
const BAR: ParityProperty[] = [
  'background-color',
  'padding-top',
  'padding-bottom',
  'border-top-width',
  'border-bottom-width',
]

const same = (key: string, selector: string, properties: ParityProperty[]): ParityElement => ({
  key,
  front: selector,
  editor: selector,
  properties,
})

/**
 * Elements compared between the editor canvas and the front end.
 * header and footer only exist in template comparisons; inside the
 * post-content scope they are absent on both sides.
 */
export const PARITY_ELEMENTS: readonly ParityElement[] = [
  same('root', '', [...TYPE, 'background-color']),
  same('h1', 'h1', TYPE),
  same('h2', 'h2', TYPE),
  same('h3', 'h3', TYPE),
  same('p', 'p', [...TYPE, 'max-width']),
  same('a', 'a:not(.wp-element-button)', ['color']),
  same('button', '.wp-element-button', [
    'font-family',
    'font-size',
    'font-weight',
    'color',
    'background-color',
    ...PADDING,
  ]),
  same('blockquote', 'blockquote', ['font-family', 'font-size', 'color', 'padding-left']),
  same('input', 'input[type=text], input[type=email], textarea', [
    'font-family',
    'font-size',
    'color',
    'background-color',
    'padding-top',
    'border-top-width',
  ]),
  same('group', '.wp-block-group', PADDING),
  same('header', 'header.wp-block-template-part', BAR),
  same('footer', 'footer.wp-block-template-part', BAR),
]
