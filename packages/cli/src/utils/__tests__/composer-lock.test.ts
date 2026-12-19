import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  COMPOSER_INSTALL_ARGS,
  ensureComposerLock,
  needsComposerLock,
  type RunCommand,
} from '../composer-lock.js'

let dir: string
let calls: string[]

function runner(results: Record<string, boolean>, onInstall?: () => void): RunCommand {
  return async (command, args) => {
    const key = `${command} ${args[0]}`
    calls.push(key)
    if (key === 'composer install' && results[key]) onInstall?.()
    return results[key] ?? false
  }
}

const requireCore = () =>
  writeFileSync(
    join(dir, 'composer.json'),
    JSON.stringify({ require: { 'stratawp/core': '~3.0.0' } })
  )

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'stratawp-lock-'))
  calls = []
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('ensureComposerLock', () => {
  it('runs nothing for a theme that does not require core', async () => {
    expect(await ensureComposerLock(dir, runner({}))).toBe('not-needed')
    writeFileSync(join(dir, 'composer.json'), JSON.stringify({ require: { php: '>=8.1' } }))
    expect(await ensureComposerLock(dir, runner({}))).toBe('not-needed')
    expect(calls).toEqual([])
  })

  it('leaves an existing lock alone', async () => {
    requireCore()
    writeFileSync(join(dir, 'composer.lock'), '{}')
    expect(await ensureComposerLock(dir, runner({}))).toBe('exists')
    expect(calls).toEqual([])
  })

  it('reports a missing Composer without trying to install', async () => {
    requireCore()
    expect(await ensureComposerLock(dir, runner({ 'composer --version': false }))).toBe(
      'no-composer'
    )
    expect(calls).toEqual(['composer --version'])
  })

  it('runs composer install and reports the lock it created', async () => {
    requireCore()
    const run = runner({ 'composer --version': true, 'composer install': true }, () =>
      writeFileSync(join(dir, 'composer.lock'), '{}')
    )
    expect(await ensureComposerLock(dir, run)).toBe('installed')
    expect(calls).toEqual(['composer --version', 'composer install'])
    expect(COMPOSER_INSTALL_ARGS).toContain('--no-interaction')
  })

  it('reports a failed install, or one that wrote no lock', async () => {
    requireCore()
    expect(
      await ensureComposerLock(
        dir,
        runner({ 'composer --version': true, 'composer install': false })
      )
    ).toBe('failed')
    expect(
      await ensureComposerLock(
        dir,
        runner({ 'composer --version': true, 'composer install': true })
      )
    ).toBe('failed')
  })
})

describe('needsComposerLock', () => {
  it('is true only when core is required and there is no lock', async () => {
    expect(await needsComposerLock(dir)).toBe(false)
    requireCore()
    expect(await needsComposerLock(dir)).toBe(true)
    writeFileSync(join(dir, 'composer.lock'), '{}')
    expect(await needsComposerLock(dir)).toBe(false)
  })
})
