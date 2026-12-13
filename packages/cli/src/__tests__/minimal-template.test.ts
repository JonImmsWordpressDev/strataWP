import { describe, it, expect } from 'vitest'
// create.ts runs its CLI on import, so the builder lives in its own module
// (create.ts re-exports it).
import { buildMinimalFunctionsPhp } from '../minimal-functions'

describe('minimal template functions.php', () => {
  it('registers generated blocks from dist inside init', () => {
    const php = buildMinimalFunctionsPhp('my-theme')
    expect(php).toContain("add_action( 'init'")
    expect(php).toContain('/inc/blocks-generated.php')
    expect(php).toContain('/dist/blocks/')
    expect(php).toContain('file_exists')
  })
})
