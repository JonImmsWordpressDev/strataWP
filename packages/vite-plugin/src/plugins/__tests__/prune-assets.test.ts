import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { pruneStaleAssets } from '../assets'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })))

function dist(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-assets-'))
  dirs.push(dir)
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true })
    fs.writeFileSync(path.join(dir, f), 'x')
  }
  return dir
}

describe('pruneStaleAssets', () => {
  it('removes hashed js, css and font files the current build did not emit', () => {
    const out = dist([
      'js/main.Ab12Cd34.js',
      'js/main.Zz99Yy88.js',
      'js/main.Zz99Yy88.js.map',
      'css/main.DEK0G2xT.css',
      'css/main.BxgBpMen.css',
      'fonts/inter.Qq11Ww22.woff2',
    ])
    const removed = pruneStaleAssets(
      out,
      new Set(['js/main.Ab12Cd34.js', 'css/main.DEK0G2xT.css', 'fonts/inter.Qq11Ww22.woff2'])
    )
    expect(removed.sort()).toEqual([
      'css/main.BxgBpMen.css',
      'js/main.Zz99Yy88.js',
      'js/main.Zz99Yy88.js.map',
    ])
    expect(fs.readdirSync(path.join(out, 'js'))).toEqual(['main.Ab12Cd34.js'])
  })

  it('leaves unhashed files and other folders alone', () => {
    const out = dist([
      'js/custom.js',
      'blocks/hero/index.js',
      'blocks/hero/render.php',
      'images/photo.Ab12Cd34.png',
      'hot',
      'tokens.css',
    ])
    expect(pruneStaleAssets(out, new Set())).toEqual([])
    for (const f of [
      'js/custom.js',
      'blocks/hero/index.js',
      'blocks/hero/render.php',
      'images/photo.Ab12Cd34.png',
      'hot',
      'tokens.css',
    ]) {
      expect(fs.existsSync(path.join(out, f)), f).toBe(true)
    }
  })

  it('does nothing when the output folders do not exist', () => {
    expect(pruneStaleAssets(dist([]), new Set())).toEqual([])
  })
})
