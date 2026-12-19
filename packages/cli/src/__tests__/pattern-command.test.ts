import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reviewTheme } from '@stratawp/theme-review'
import { listOption, parseInserter, patternCommand } from '../commands/pattern'

vi.mock('ora', () => ({
  default: () => {
    const spinner: Record<string, unknown> = {}
    for (const key of ['start', 'succeed', 'fail', 'warn', 'stop']) spinner[key] = () => spinner
    return spinner
  },
}))

const BASIC_TEMPLATE = join(__dirname, '..', '..', 'templates', 'basic-theme')
const SKIP = new Set(['node_modules', 'dist', 'vendor'])

describe('patternCommand', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'stratawp-pattern-'))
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

  it('uses the Text Domain from style.css for the slug and the strings', async () => {
    await writeFile(join(dir, 'style.css'), '/*\nTheme Name: Mine\nText Domain: mine-theme\n*/\n')

    await patternCommand('Hero Banner', { category: 'banner, featured' })

    const content = await readFile(join(dir, 'patterns/hero-banner.php'), 'utf8')
    expect(content).toContain(' * Slug: mine-theme/hero-banner\n')
    expect(content).toContain(' * Categories: banner, featured\n')
    expect(content).toContain("esc_html_e( 'Hero Banner', 'mine-theme' )")
  })

  it('writes Block Types and Inserter: no', async () => {
    await patternCommand('post intro', {
      blockTypes: 'core/post-content',
      inserter: 'false',
    })

    const content = await readFile(join(dir, 'patterns/post-intro.php'), 'utf8')
    expect(content).toContain(' * Block Types: core/post-content\n')
    expect(content).toContain(' * Inserter: no\n')
  })

  it('refuses to overwrite an existing pattern without --force', async () => {
    await patternCommand('hero', {})
    await writeFile(join(dir, 'patterns/hero.php'), 'mine')

    await expect(patternCommand('hero', {})).rejects.toThrow('exit 1')
    expect(await readFile(join(dir, 'patterns/hero.php'), 'utf8')).toBe('mine')

    await patternCommand('hero', { force: true })
    expect(await readFile(join(dir, 'patterns/hero.php'), 'utf8')).toContain('Title: Hero')
  })

  it('rejects an invalid --inserter or block type before writing anything', async () => {
    await expect(patternCommand('hero', { inserter: 'maybe' })).rejects.toThrow('exit 1')
    await expect(patternCommand('hero', { blockTypes: 'post-content' })).rejects.toThrow('exit 1')
    await expect(readFile(join(dir, 'patterns/hero.php'), 'utf8')).rejects.toThrow()
  })

  it('writes a pattern the theme review accepts in a scaffolded theme', async () => {
    await cp(BASIC_TEMPLATE, dir, {
      recursive: true,
      filter: (src) => !src.split(sep).some((part) => SKIP.has(part)),
    })
    const before = reviewTheme(dir).findings.map((f) => `${f.ruleId} ${f.file ?? ''} ${f.message}`)

    await patternCommand('Event Signup', { category: 'call-to-action' })
    await patternCommand('Post Footer', { blockTypes: 'core/post-content', inserter: 'no' })

    const after = reviewTheme(dir).findings.map((f) => `${f.ruleId} ${f.file ?? ''} ${f.message}`)
    expect(after).toEqual(before)
    const content = await readFile(join(dir, 'patterns/event-signup.php'), 'utf8')
    expect(content).toContain(' * Slug: strata-basic/event-signup\n')
  })
})

describe('option parsing', () => {
  it('splits comma-separated lists', () => {
    expect(listOption(' a, b ,,c ')).toEqual(['a', 'b', 'c'])
    expect(listOption(undefined)).toEqual([])
  })

  it('reads --inserter', () => {
    expect(parseInserter(undefined)).toBe(true)
    expect(parseInserter('false')).toBe(false)
    expect(parseInserter('No')).toBe(false)
    expect(parseInserter('true')).toBe(true)
    expect(parseInserter('maybe')).toBeUndefined()
  })
})
