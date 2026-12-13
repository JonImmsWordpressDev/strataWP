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
  // The social link anchor is an <a> on the front end but a <button> in the
  // editor, so it is compared through its list item (social-link) instead.
  same('a', 'a:not(.wp-element-button):not(.wp-block-social-link-anchor)', ['color']),
  same('social-link', '.wp-block-social-link', ['color', 'background-color', ...PADDING]),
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
  // First visible match is the outermost group, which carries the chrome.
  same('header-group', 'header.wp-block-template-part .wp-block-group', BAR),
  same('footer', 'footer.wp-block-template-part', BAR),
  same('footer-group', 'footer.wp-block-template-part .wp-block-group', BAR),
]

const TEMPLATE_KEYS = ['root', 'header', 'header-group', 'footer', 'footer-group']

/**
 * Elements compared in template tests: the template chrome only. The front
 * end renders real post content where the Site Editor shows the post-content
 * placeholder, so content elements would match different elements or nothing.
 */
export const TEMPLATE_PARITY_ELEMENTS: readonly ParityElement[] = PARITY_ELEMENTS.filter(
  (element) => TEMPLATE_KEYS.includes(element.key)
)
