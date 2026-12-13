import { describe, expect, it } from 'vitest'
import { PARITY_ELEMENTS, TEMPLATE_PARITY_ELEMENTS } from '../elements'

describe('TEMPLATE_PARITY_ELEMENTS', () => {
  it('keeps only the template chrome: root, header and footer', () => {
    expect(TEMPLATE_PARITY_ELEMENTS.map((element) => element.key)).toEqual([
      'root',
      'header',
      'footer',
    ])
  })

  it('reuses the page definitions unchanged', () => {
    for (const element of TEMPLATE_PARITY_ELEMENTS) {
      expect(PARITY_ELEMENTS).toContain(element)
    }
  })
})
