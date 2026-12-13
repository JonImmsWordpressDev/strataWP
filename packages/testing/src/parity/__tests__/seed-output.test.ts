// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { parseSeedOutput } from '../seed-output'

describe('parseSeedOutput', () => {
  it('extracts the seed object between markers amid other output', () => {
    const seed = {
      stylesheet: 'basic-theme',
      frontTemplate: 'front-page',
      pages: [{ slug: 'home', id: 4, url: 'http://localhost/home/', pattern: 'hero' }],
    }
    const stdout = `Success: something\nPARITY_JSON_BEGIN\n${JSON.stringify(seed)}\nPARITY_JSON_END\nDone`
    expect(parseSeedOutput(stdout)).toEqual(seed)
  })

  it('throws a clear error without markers', () => {
    expect(() => parseSeedOutput('nothing here')).toThrow(
      'Parity seed output had no PARITY_JSON_BEGIN/END block'
    )
  })
})
