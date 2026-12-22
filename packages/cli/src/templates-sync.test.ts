import { describe, it, expect } from 'vitest'
import { execFileSync } from 'child_process'
import fs from 'fs-extra'
import path from 'path'
import { fileURLToPath } from 'url'

/**
 * The bundled templates are generated from the example themes by
 * scripts/sync-templates.mjs (#204), so edit the example, never the template.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const cliRoot = path.join(__dirname, '..')
const templatesDir = path.join(cliRoot, 'templates')
const THEMES = ['basic-theme', 'advanced-theme', 'store-theme']

describe('sync-templates', () => {
  it('leaves nothing to change: the templates match the examples', () => {
    const output = execFileSync(
      process.execPath,
      [path.join(cliRoot, 'scripts', 'sync-templates.mjs'), '--check'],
      { encoding: 'utf8' }
    )
    expect(output).toContain('templates match the examples')
  }, 30_000)

  it.each(THEMES)('%s has no monorepo-only files or settings', (theme) => {
    const dir = path.join(templatesDir, theme)
    expect(fs.existsSync(path.join(dir, 'composer.lock'))).toBe(false)

    const pkg = fs.readJsonSync(path.join(dir, 'package.json'))
    expect(pkg.private).toBeUndefined()
    expect(pkg.scripts.typecheck).toBe('tsc --noEmit')
    expect(pkg.scripts.review).toBe('stratawp-review')
    expect(pkg.devDependencies['@stratawp/theme-review']).toBe('workspace:*')

    const tsconfig = fs.readJsonSync(path.join(dir, 'tsconfig.json'))
    expect(tsconfig.extends).toBeUndefined()
    expect(tsconfig.compilerOptions.composite).toBeUndefined()
    expect(tsconfig.compilerOptions.jsxImportSource).toBe('react')
    // The @wordpress/blocks 12 types, not the 15.x stub @types/wordpress__block-editor asks for.
    expect(fs.readFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'utf8')).toMatch(
      /overrides:\n {2}'@types\/wordpress__blocks': \^12\./
    )

    const composer = fs.readJsonSync(path.join(dir, 'composer.json'))
    expect(composer.repositories ?? []).not.toContainEqual(
      expect.objectContaining({ type: 'path' })
    )

    const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8')
    expect(readme).not.toContain('](../../')
    expect(readme).toContain('## StrataWP core')
  })

  it.each(THEMES)('%s keeps its template-only AI protocol files', (theme) => {
    const dir = path.join(templatesDir, theme)
    for (const file of ['AGENTS.md', '.aiignore', '.ai/ONBOARDING.md', 'pnpm-workspace.yaml']) {
      expect(fs.existsSync(path.join(dir, file)), file).toBe(true)
    }
  })
})
