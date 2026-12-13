import { describe, expect, it } from 'vitest'
import { PARITY_ELEMENTS, TEMPLATE_PARITY_ELEMENTS } from '../elements'

describe('TEMPLATE_PARITY_ELEMENTS', () => {
  it('keeps only the template chrome: root, header, footer and their groups', () => {
    expect(TEMPLATE_PARITY_ELEMENTS.map((element) => element.key)).toEqual([
      'root',
      'header',
      'header-group',
      'footer',
      'footer-group',
    ])
  })

  it('measures the outermost group inside the header and footer parts', () => {
    const byKey = (key: string) => PARITY_ELEMENTS.find((element) => element.key === key)
    expect(byKey('header-group')?.front).toBe('header.wp-block-template-part .wp-block-group')
    expect(byKey('header-group')?.editor).toBe('header.wp-block-template-part .wp-block-group')
    expect(byKey('footer-group')?.front).toBe('footer.wp-block-template-part .wp-block-group')
    expect(byKey('footer-group')?.editor).toBe('footer.wp-block-template-part .wp-block-group')
  })

  it('reuses the page definitions unchanged', () => {
    for (const element of TEMPLATE_PARITY_ELEMENTS) {
      expect(PARITY_ELEMENTS).toContain(element)
    }
  })
})
