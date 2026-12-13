import { afterEach, describe, expect, it } from 'vitest'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { FileFilter } from '../file-filter'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.removeSync(d)))

describe('FileFilter', () => {
  it('never uploads the bake manifest or the bake staging folder', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'file-filter-'))
    dirs.push(dir)
    for (const rel of [
      'style.css',
      'templates/index.html',
      '.stratawp-bake.json',
      '.stratawp-bake-staging/new/templates/index.html',
      '.stratawp-bake-staging/backup/theme.json',
    ]) {
      fs.outputFileSync(path.join(dir, rel), 'x')
    }
    const files = await new FileFilter(dir).scanDirectory('/remote')
    expect(files.map((f) => f.relativePath.split(path.sep).join('/')).sort()).toEqual([
      'style.css',
      'templates/index.html',
    ])
  })
})
