import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { measureDist, formatDistReport } from '../commands/build'

describe('build --analyze', () => {
  let dist: string

  beforeEach(async () => {
    dist = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-analyze-')), 'dist')
    await fs.outputFile(path.join(dist, 'js/main.js'), 'a'.repeat(5000))
    await fs.outputFile(path.join(dist, 'css/main.css'), 'b'.repeat(2000))
    await fs.outputFile(path.join(dist, 'js/main.js.map'), 'c'.repeat(9000))
    await fs.outputFile(path.join(dist, '.vite/manifest.json'), '{}')
  })

  afterEach(() => fs.remove(path.dirname(dist)))

  it('lists what ships, largest first, with gzip sizes for text', async () => {
    const files = await measureDist(dist)
    expect(files.map((file) => file.path)).toEqual(['js/main.js', 'css/main.css'])
    expect(files[0].size).toBe(5000)
    expect(files[0].gzip).toBeLessThan(100)
  })

  it('does not gzip images and fonts, which are already compressed', async () => {
    await fs.outputFile(path.join(dist, 'images/hero.avif'), 'x'.repeat(9999))
    expect((await measureDist(dist))[0]).toEqual({
      path: 'images/hero.avif',
      size: 9999,
      gzip: null,
    })
  })

  it('prints totals and says how many small files it left out', async () => {
    for (let i = 0; i < 40; i++) await fs.outputFile(path.join(dist, `js/chunk-${i}.js`), 'x')
    const report = formatDistReport(await measureDist(dist), 10)
    expect(report).toContain('js/main.js')
    expect(report).toContain('32 smaller files')
    expect(report).toContain('42 files')
  })
})
