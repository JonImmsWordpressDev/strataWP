import { describe, it, expect } from 'vitest'
import { buildMinimalHeaderPart } from './minimal-files'
import { hasLogoBesideTitle } from './test-utils/markup'

describe('minimal template files', () => {
  it('shows the site logo beside the title in the header part', () => {
    expect(hasLogoBesideTitle(buildMinimalHeaderPart())).toBe(true)
  })

  it('references no spacing preset the minimal theme.json does not define', () => {
    expect(buildMinimalHeaderPart()).not.toContain('var:preset|spacing|')
  })
})
