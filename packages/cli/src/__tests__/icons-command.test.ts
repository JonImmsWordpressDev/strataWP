import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'child_process'
import AdmZip from 'adm-zip'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

// These run the built CLI. In 3.2.0 all three commands crashed only once bundled:
// `await import('fs-extra')` has no named readFile/writeFile in plain Node, and Vitest hides that.
const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist', 'index.js')

// Each test starts the built CLI up to four times, one after the other. A start loads the whole
// bundle: 0.3 s on an idle laptop, over 1.5 s in a busy container that shares the machine's files.
const SPAWN_TIMEOUT = 30_000

describe('icons commands (built CLI)', { timeout: SPAWN_TIMEOUT }, () => {
  let theme: string
  let zip: string

  const run = (...args: string[]) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: theme, encoding: 'utf8' })
    return { code: result.status, output: result.stdout + result.stderr }
  }
  const makeZip = (file: string, icon: string) => {
    const archive = new AdmZip()
    archive.addFile('font/flaticon.css', Buffer.from(`.flaticon-${icon}:before { content: "a"; }`))
    archive.addFile('font/flaticon.woff2', Buffer.from('font'))
    archive.writeZip(file)
  }

  beforeEach(async () => {
    theme = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-icons-'))
    await fs.writeFile(path.join(theme, 'functions.php'), '<?php // Icons')
    zip = path.join(theme, 'icons.zip')
    makeZip(zip, 'star')
  })

  afterEach(() => fs.remove(theme))

  it('sets up the folder without a ZIP', () => {
    const { code, output } = run('icons:setup')
    expect(output).not.toContain('TypeError')
    expect(code).toBe(0)
    expect(fs.existsSync(path.join(theme, 'src/icons/README.md'))).toBe(true)
  })

  it('extracts a ZIP and lists its icons', () => {
    expect(run('icons:setup', '--zip', zip)).toMatchObject({ code: 0 })
    expect(fs.existsSync(path.join(theme, 'src/icons/fonts/flaticon.woff2'))).toBe(true)
    const list = run('icons:list')
    expect(list.code).toBe(0)
    expect(list.output).toContain('flaticon-star')
  })

  it('replaces the icons on update', () => {
    run('icons:setup', '--zip', zip)
    makeZip(zip, 'heart')
    expect(run('icons:update', '--zip', zip)).toMatchObject({ code: 0 })
    expect(run('icons:list').output).toContain('flaticon-heart')
  })

  it('keeps the icons it has when the new ZIP is missing or broken', () => {
    run('icons:setup', '--zip', zip)
    expect(run('icons:update', '--zip', 'nope.zip').code).toBe(1)
    fs.writeFileSync(path.join(theme, 'broken.zip'), 'not a zip')
    expect(run('icons:update', '--zip', 'broken.zip').code).toBe(1)
    expect(run('icons:list').output).toContain('flaticon-star')
  })
})
