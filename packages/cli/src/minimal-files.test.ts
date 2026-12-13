import { describe, it, expect } from 'vitest'
import { buildMinimalHeaderPart } from './minimal-files'
import { hasLogoBesideTitle } from './test-utils/markup'

describe('minimal template files', () => {
  it('shows the site logo beside the title in the header part', () => {
    expect(hasLogoBesideTitle(buildMinimalHeaderPart())).toBe(true)
  })
})
