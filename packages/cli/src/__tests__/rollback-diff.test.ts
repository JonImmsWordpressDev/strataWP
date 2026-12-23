import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SnapshotManager } from '@stratawp/sync'
import fs from 'fs-extra'
import os from 'os'
import path from 'path'
import { rollbackDiffCommand, rollbackMarkStableCommand } from '../commands/rollback'

describe('rollback:diff and rollback:mark-stable', () => {
  const start = process.cwd()
  let root: string
  let theme: string
  let ids: string[]
  let logged: string[]
  const out = () => logged.join('\n')

  const snapshot = async (databaseDump = '-- No database in deploy snapshots (production)') => {
    const { id } = await new SnapshotManager().createSnapshot({
      environment: 'production',
      themePath: theme,
      databaseDump,
    })
    ids.push(id)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }

  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-diff-')))
    theme = path.join(root, 'theme')
    ids = []
    logged = []
    await fs.outputFile(path.join(theme, 'style.css'), 'one')
    await fs.outputFile(path.join(theme, 'parts/old.html'), 'old')
    await fs.outputFile(path.join(theme, 'functions.php'), '<?php')
    process.chdir(theme)
    vi.spyOn(console, 'log').mockImplementation((...args) => void logged.push(args.join(' ')))
    process.exitCode = undefined
  })

  afterEach(async () => {
    process.chdir(start)
    process.exitCode = undefined
    vi.restoreAllMocks()
    await fs.remove(root)
  })

  it('lists added, deleted and changed theme files, by snapshot id', async () => {
    await snapshot()
    await fs.writeFile(path.join(theme, 'style.css'), 'two')
    await fs.remove(path.join(theme, 'parts/old.html'))
    await fs.outputFile(path.join(theme, 'parts/new.html'), 'new')
    await snapshot()

    await rollbackDiffCommand(ids[0], ids[1])
    expect(out()).toContain('+ parts/new.html')
    expect(out()).toContain('- parts/old.html')
    expect(out()).toContain('~ style.css')
    expect(out()).not.toContain('functions.php')
    expect(out()).toContain('no database')
    expect(process.exitCode).toBeUndefined()
  })

  it('says so when nothing changed, by position', async () => {
    await snapshot()
    await snapshot()
    await rollbackDiffCommand('2', '1')
    expect(out()).toContain('No theme files changed')
  })

  it('still compares the databases when both snapshots have one', async () => {
    await snapshot('CREATE TABLE `wp_posts` (id int);')
    await snapshot('CREATE TABLE `wp_posts` (id int);\nCREATE TABLE `wp_extra` (id int);')
    await rollbackDiffCommand(ids[0], ids[1])
    expect(out()).toContain('+ wp_extra')
  })

  it('exits 1 for a snapshot that is not there', async () => {
    await snapshot()
    await rollbackDiffCommand('1', '9')
    expect(process.exitCode).toBe(1)
    process.exitCode = undefined
    await rollbackMarkStableCommand('nope')
    expect(process.exitCode).toBe(1)
  })

  it('marks a snapshot stable by id', async () => {
    await snapshot()
    await rollbackMarkStableCommand(ids[0])
    expect((await new SnapshotManager().listSnapshots())[0].status).toBe('stable')
  })
})
