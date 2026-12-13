import { describe, it, expect } from 'vitest'
import {
  buildMinimalHeaderPart,
  buildMinimalIndexTemplate,
  buildMinimalPageTemplate,
  buildMinimalSingleTemplate,
} from './minimal-files'
import { hasLogoBesideTitle, unlockedTemplateBlocks } from './test-utils/markup'

describe('minimal template files', () => {
  it('shows the site logo beside the title in the header part', () => {
    expect(hasLogoBesideTitle(buildMinimalHeaderPart())).toBe(true)
  })

  it('references no spacing preset the minimal theme.json does not define', () => {
    expect(buildMinimalHeaderPart()).not.toContain('var:preset|spacing|')
  })

  it('locks the header, footer, title and content in the templates', () => {
    for (const markup of [
      buildMinimalIndexTemplate(),
      buildMinimalSingleTemplate(),
      buildMinimalPageTemplate(),
    ]) {
      expect(unlockedTemplateBlocks(markup)).toEqual([])
    }
    expect(buildMinimalPageTemplate()).toContain('wp:post-content')
    expect(buildMinimalIndexTemplate()).toContain('<!-- wp:post-title {"isLink":true} /-->')
  })
})
