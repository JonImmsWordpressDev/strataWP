import { describe, it, expect, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { computeBuildHash } from '../build-hash'

const dirs: string[] = []
function theme(manifest?: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-hash-'))
  dirs.push(dir)
  if (manifest !== undefined) {
    fs.mkdirSync(path.join(dir, 'dist', '.vite'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'dist', '.vite', 'manifest.json'), manifest)
  }
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('computeBuildHash', () => {
  it('is the SHA-256 of dist/.vite/manifest.json', async () => {
    const manifest = '{"src/js/main.ts":{"file":"assets/main-abc123.js"}}'
    expect(await computeBuildHash(theme(manifest))).toBe(
      createHash('sha256').update(manifest).digest('hex')
    )
  })

  it('changes when the build changes', async () => {
    const a = await computeBuildHash(theme('{"main":{"file":"assets/main-abc.js"}}'))
    const b = await computeBuildHash(theme('{"main":{"file":"assets/main-def.js"}}'))
    expect(a).not.toBe(b)
  })

  it('is empty when the theme has no build', async () => {
    expect(await computeBuildHash(theme())).toBe('')
  })
})
