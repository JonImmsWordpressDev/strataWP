import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'fs-extra'
import os from 'node:os'
import path from 'node:path'
import { AUTHOR_PLACEHOLDER, authorOrPlaceholder, contributorSlug, gitUserName } from '../author.js'

describe('authorOrPlaceholder', () => {
  it('keeps a given author and falls back to the placeholder', () => {
    expect(authorOrPlaceholder('Ada Lovelace')).toBe('Ada Lovelace')
    expect(authorOrPlaceholder('  Ada  ')).toBe('Ada')
    expect(authorOrPlaceholder('')).toBe(AUTHOR_PLACEHOLDER)
    expect(authorOrPlaceholder('   ')).toBe(AUTHOR_PLACEHOLDER)
    expect(authorOrPlaceholder(undefined)).toBe(AUTHOR_PLACEHOLDER)
  })
})

describe('contributorSlug', () => {
  it('makes an ASCII username, or the placeholder', () => {
    expect(contributorSlug('Ada Lovelace')).toBe('adalovelace')
    expect(contributorSlug('')).toBe('yourname')
    expect(contributorSlug('日本語')).toBe('yourname')
    expect(contributorSlug(AUTHOR_PLACEHOLDER)).toBe('yourname')
  })
})

describe('gitUserName', () => {
  let dir: string
  const saved = { ...process.env }

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-git-author-'))
    // Keep the machine's own git identity out of the test.
    process.env.GIT_CONFIG_GLOBAL = path.join(dir, 'empty-gitconfig')
    process.env.GIT_CONFIG_NOSYSTEM = '1'
    await fs.writeFile(process.env.GIT_CONFIG_GLOBAL, '')
    execFileSync('git', ['init', '-q', dir])
  })

  afterEach(async () => {
    process.env = { ...saved }
    await fs.remove(dir)
  })

  it('reads user.name', async () => {
    execFileSync('git', ['-C', dir, 'config', 'user.name', 'Ada Lovelace'])
    expect(await gitUserName(dir)).toBe('Ada Lovelace')
  })

  it('is empty when user.name is not set', async () => {
    expect(await gitUserName(dir)).toBe('')
  })

  it('is empty when user.name is blank', async () => {
    execFileSync('git', ['-C', dir, 'config', 'user.name', '   '])
    expect(await gitUserName(dir)).toBe('')
  })

  it('is empty, not an error, when the directory does not exist', async () => {
    expect(await gitUserName(path.join(dir, 'missing'))).toBe('')
  })
})
