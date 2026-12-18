import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { partCommand } from '../commands/part'

const spinnerMessages = vi.hoisted(() => [] as string[])

vi.mock('ora', () => ({
  default: () => {
    const spinner: Record<string, unknown> = {}
    for (const key of ['start', 'fail', 'warn', 'stop']) spinner[key] = () => spinner
    spinner.succeed = (text?: string) => {
      if (text) spinnerMessages.push(text)
      return spinner
    }
    return spinner
  },
}))

// The spinner text is coloured; compare it without the escape codes.
const plain = (text: string) => stripVTControlCharacters(text)

describe('partCommand', () => {
  let dir: string

  beforeEach(async () => {
    spinnerMessages.length = 0
    dir = await mkdtemp(join(tmpdir(), 'stratawp-part-'))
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

  it('writes parts/<slug>.html and registers it in theme.json', async () => {
    await writeFile(join(dir, 'theme.json'), '{\n  "version": 3\n}\n')

    await partCommand('Site Footer', { type: 'footer' })

    expect(await readFile(join(dir, 'parts/site-footer.html'), 'utf8')).toContain('wp:navigation')
    const themeJson = JSON.parse(await readFile(join(dir, 'theme.json'), 'utf8'))
    expect(themeJson.templateParts).toEqual([
      { name: 'site-footer', title: 'Site Footer', area: 'footer' },
    ])
  })

  it('says it updated theme.json, which it did not create', async () => {
    await writeFile(join(dir, 'theme.json'), '{\n  "version": 3\n}\n')

    await partCommand('Site Footer', { type: 'footer' })

    expect(spinnerMessages.map(plain)).toEqual([
      `Created ${join('parts', 'site-footer.html')}`,
      'Updated theme.json',
    ])
  })

  it('writes the part without a theme.json and does not create one', async () => {
    await partCommand('extra', { type: 'custom' })

    expect(existsSync(join(dir, 'parts/extra.html'))).toBe(true)
    expect(existsSync(join(dir, 'theme.json'))).toBe(false)
  })

  it('refuses to overwrite an existing part', async () => {
    await partCommand('extra', { type: 'custom' })
    await expect(partCommand('extra', { type: 'custom' })).rejects.toThrow('exit 1')
  })

  it('rejects an unknown type before writing anything', async () => {
    await expect(partCommand('x', { type: 'menu' as never })).rejects.toThrow('exit 1')
    expect(existsSync(join(dir, 'parts'))).toBe(false)
  })

  it('leaves files untouched when theme.json is invalid', async () => {
    await writeFile(join(dir, 'theme.json'), '{ nope')
    await expect(partCommand('header', { type: 'header' })).rejects.toThrow('exit 1')
    expect(existsSync(join(dir, 'parts'))).toBe(false)
    expect(await readFile(join(dir, 'theme.json'), 'utf8')).toBe('{ nope')
  })
})
