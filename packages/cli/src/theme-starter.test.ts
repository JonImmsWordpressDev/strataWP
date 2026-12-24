import { describe, it, expect } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import { fileURLToPath } from 'url'

/**
 * What someone meets on day one with a theme from `npx create-stratawp`: the
 * menu is theirs, the home page they choose shows its own content, the README
 * is about their theme, and the linters run.
 */

const here = path.dirname(fileURLToPath(import.meta.url))
const templatesDir = path.join(here, '..', 'templates')
const THEMES = ['basic-theme', 'advanced-theme', 'store-theme']

describe.each(THEMES)('%s starter', (theme) => {
  const dir = path.join(templatesDir, theme)
  const read = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8')
  const json = (file: string) => JSON.parse(read(file))

  it("shows the site's own menu, not links written into the pattern", () => {
    const patterns = fs
      .readdirSync(path.join(dir, 'patterns'), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.php'))
    for (const file of patterns) {
      expect(read(`patterns/${file}`), file).not.toMatch(/"url":"\/[^"]*"/)
    }
    expect(read('patterns/header-default.php')).toMatch(/<!-- wp:navigation \{.*\} \/-->/)
  })

  it('leaves in-page links to the browser, which also moves keyboard focus', () => {
    const script = read('src/js/main.ts')
    expect(script).not.toContain('preventDefault')
    expect(script).not.toMatch(/^\s*console\.log\('.*loaded/m)
  })

  it('scrolls smoothly only for people who have not asked for less motion', () => {
    expect(read('src/scss/_reset.scss')).toMatch(
      /@media \(prefers-reduced-motion: no-preference\) \{\s*html \{\s*scroll-behavior: smooth;/
    )
  })

  it('shows the content of the page chosen as the home page', () => {
    expect(read('templates/front-page.html')).toMatch(/wp:pattern \{"slug":"[\w-]+\/front-page"\}/)
    const pattern = read('patterns/front-page.php')
    expect(pattern).toContain("get_option( 'page_on_front' )")
    expect(pattern).toContain('wp:post-content')
    expect(pattern).toContain('/home-content"}')
  })

  it('has a README about the theme, not about the StrataWP repository', () => {
    const readme = read('README.md')
    expect(readme).not.toContain('examples/')
    expect(readme).not.toContain('git clone')
    expect(readme).not.toMatch(/\]\(\.\.\//)
    expect(readme).toContain('pnpm install')
    expect(readme).toContain('stratawp bundle')
  })

  it('can lint and format its JavaScript, and lint its PHP', () => {
    const { scripts, devDependencies } = json('package.json')
    expect(scripts['lint:js']).toBe('eslint .')
    expect(scripts['lint:php']).toBe('composer run lint')
    // Prettier must not touch block markup: templates/*.html would come out invalid.
    expect(scripts.format).toBe('prettier --write "**/*.{js,mjs,ts,tsx,json,md}"')
    expect(scripts['format:check']).toBe('prettier --check "**/*.{js,mjs,ts,tsx,json,md}"')
    for (const name of ['eslint', '@eslint/js', 'typescript-eslint', 'globals', 'prettier']) {
      expect(devDependencies, name).toHaveProperty(name)
    }
    expect(fs.existsSync(path.join(dir, 'eslint.config.js'))).toBe(true)
    expect(fs.existsSync(path.join(dir, '.prettierrc.json'))).toBe(true)

    const composer = json('composer.json')
    expect(composer.scripts.lint).toBe('phpcs')
    expect(composer['require-dev']).toHaveProperty('wp-coding-standards/wpcs')
    expect(composer.config['allow-plugins']).toEqual({
      'dealerdirect/phpcodesniffer-composer-installer': true,
    })
  })
})
