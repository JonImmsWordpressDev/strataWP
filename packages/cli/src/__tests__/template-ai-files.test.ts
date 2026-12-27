import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The site-build playbook and brief ship in every bundled theme. The AI protocol
// files are template-only, so nothing syncs them: they are kept identical here.

const TEMPLATES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates')
const THEMES = ['basic-theme', 'advanced-theme', 'store-theme']
const SKILL = '.ai/skills/site-build/SKILL.md'

function read(file: string): string {
  const path = join(TEMPLATES_DIR, 'basic-theme', file)
  return existsSync(path) ? readFileSync(path, 'utf-8') : ''
}

/** AGENTS.md and every file under .ai/, as path -> sha256. */
function aiFiles(theme: string): Record<string, string> {
  const root = join(TEMPLATES_DIR, theme)
  const under = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? under(join(dir, entry.name)) : [join(dir, entry.name)]
    )
  const files = [join(root, 'AGENTS.md'), ...under(join(root, '.ai'))].sort()
  return Object.fromEntries(
    files.map((file) => [
      relative(root, file),
      createHash('sha256').update(readFileSync(file)).digest('hex'),
    ])
  )
}

describe('AI files in the bundled templates', () => {
  it('AGENTS.md and every file under .ai/ are byte-identical across the three templates', () => {
    const basic = aiFiles('basic-theme')
    for (const theme of THEMES.slice(1)) expect(aiFiles(theme), theme).toEqual(basic)
  })

  it('SKILLS.md and AGENTS.md name the site-build skill', () => {
    expect(read('.ai/SKILLS.md')).toContain('skills/site-build/SKILL.md')
    expect(read('AGENTS.md')).toContain('skills/site-build/SKILL.md')
  })

  it('the playbook has its ten steps in order', () => {
    const headings = [...read(SKILL).matchAll(/^## (\d+)\. (.+)$/gm)]
    expect(headings.map((m) => m[1])).toEqual(Array.from({ length: 10 }, (_, i) => String(i + 1)))
    expect(headings.map((m) => m[2])).toEqual([
      'Onboard',
      'Brief',
      'WordPress',
      'Design tokens',
      'Structure',
      'Page layouts',
      'Custom blocks, only when needed',
      'Content',
      'Check',
      'Hand off',
    ])
  })

  it('every step of the playbook says how to tell it worked', () => {
    const steps = read(SKILL)
      .split(/^## /m)
      .filter((section) => /^\d+\. /.test(section))
    const unchecked = steps.filter((step) => !step.includes('It worked when'))
    expect(unchecked.map((step) => step.split('\n')[0])).toEqual([])
  })

  it('the playbook covers the cases agents meet', () => {
    const skill = read(SKILL)
    for (const text of [
      'WP_ENV_PORT',
      'WP_BASE_URL',
      '.wp-env.json',
      'existing local site',
      'out of scope',
      '.ai/site-seed.sh',
      'HANDOFF.md',
      'e2e/smoke',
      'deploy:setup',
      'Do not deploy',
    ])
      expect(skill).toContain(text)
    expect(skill).not.toContain('.ai/HANDOFF.md')
  })

  it('the seed sets permalinks, so a rebuilt site has working links', () => {
    expect(read(SKILL)).toContain("wpc rewrite structure '/%postname%/' --hard")
  })

  it('the playbook warns about pages shadowed by the advanced archive slugs', () => {
    const skill = read(SKILL)
    expect(skill).toContain('`portfolio`, `team`, `testimonials` or `case-studies`')
    expect(skill).toContain("shows that page's content")
  })

  it('the playbook says a deploy uploads the theme only', () => {
    expect(read(SKILL)).toContain('deploying uploads the theme only')
  })

  it('the playbook names the site, not only its pages', () => {
    expect(read(SKILL)).toContain('blogname')
  })

  it('the playbook looks at whole pages, not only the first screen', () => {
    expect(read(SKILL)).toContain('--full-page')
  })

  it('the playbook requires a review with no errors and no warnings', () => {
    const skill = read(SKILL)
    expect(skill).toContain('0 errors, 0 warnings')
    expect(skill).not.toMatch(/reports 0 errors(?!, 0 warnings)/)
  })

  it('the playbook keeps the .wp-env.json a theme ships with, and creates a missing one', () => {
    const step =
      read(SKILL)
        .split(/^## /m)
        .find((section) => section.startsWith('3. ')) ?? ''
    expect(step).toContain('do not overwrite it')
    expect(step).toContain('If there is none')
  })

  it('the brief form has every section', () => {
    const brief = read('.ai/site-brief.md')
    for (const heading of [
      'Business and audience',
      'Pages',
      'Navigation',
      'Brand',
      'Tone',
      'Content supplied',
      'Placeholders',
      'Out of scope',
    ])
      expect(brief).toContain(`## ${heading}`)
  })
})
