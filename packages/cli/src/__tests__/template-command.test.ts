import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { templateCommand } from '../commands/template'

vi.mock('ora', () => ({
  default: () => {
    const spinner: Record<string, unknown> = {}
    for (const key of ['start', 'succeed', 'fail', 'warn', 'stop']) spinner[key] = () => spinner
    return spinner
  },
}))

describe('templateCommand', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stratawp-template-'))
    vi.spyOn(process, 'cwd').mockReturnValue(dir)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`exit ${code}`)
    }) as never)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await rm(dir, { recursive: true, force: true })
  })

  it('writes the template and registers it so editors can choose it', async () => {
    await writeFile(join(dir, 'theme.json'), '{\n  "version": 3\n}\n')

    await templateCommand('landing', { type: 'page' })

    expect(await readFile(join(dir, 'templates/landing.html'), 'utf8')).toContain('wp:post-content')
    const themeJson = JSON.parse(await readFile(join(dir, 'theme.json'), 'utf8'))
    expect(themeJson.customTemplates).toEqual([
      { name: 'landing', title: 'Landing', postTypes: ['page'] },
    ])
  })

  it('names a post type template the way WordPress looks it up', async () => {
    await templateCommand('single-case_study', { type: 'single' })

    expect(existsSync(join(dir, 'templates/single-case_study.html'))).toBe(true)
    await expect(templateCommand('single-case_study', { type: 'single' })).rejects.toThrow('exit 1')
  })

  it('writes nothing when theme.json is not valid JSON', async () => {
    await writeFile(join(dir, 'theme.json'), '{ nope')

    await expect(templateCommand('landing', { type: 'page' })).rejects.toThrow('exit 1')

    expect(existsSync(join(dir, 'templates/landing.html'))).toBe(false)
    expect(await readFile(join(dir, 'theme.json'), 'utf8')).toBe('{ nope')
  })
})
