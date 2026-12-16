import { describe, it, expect, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'
import type { Plugin } from 'vite'
import { generateThemeTokens, strataWPTokenSource } from '../tokens-source'
import { strataWP } from '../../index'

const THEME_JSON = `{
  "version": 3,
  "settings": {
    "color": {
      "palette": []
    },
    "custom": { "keep": "me" }
  }
}
`

function theme(tokens: Record<string, unknown>): string {
  const root = mkdtempSync(join(tmpdir(), 'stratawp-token-source-'))
  writeFileSync(join(root, 'theme.json'), THEME_JSON)
  writeFileSync(join(root, 'main.js'), 'export const x = 1\n')
  mkdirSync(join(root, 'tokens'))
  for (const [name, data] of Object.entries(tokens)) {
    writeFileSync(
      join(root, 'tokens', name),
      typeof data === 'string' ? data : JSON.stringify(data)
    )
  }
  return root
}

const COLOR = {
  color: {
    $type: 'color',
    $extensions: { 'org.wordpress': { contrastPairs: [['gray', 'base']] } },
    base: { $value: '#ffffff', $description: 'Base' },
    gray: { $value: '#999999', $description: 'Gray' },
  },
}

const reporter = () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() })

async function viteBuild(root: string, plugins: Plugin[]) {
  await build({
    root,
    logLevel: 'silent',
    configFile: false,
    build: { outDir: 'dist', rollupOptions: { input: join(root, 'main.js') } },
    plugins,
  })
}

describe('strataWPTokenSource', () => {
  it('is added only when tokens.source is set, before the tokens output step', () => {
    expect(strataWP({ tokens: true }).map((p) => p.name)).not.toContain('stratawp:tokens-source')
    const names = strataWP({ tokens: { source: true } }).map((p) => p.name)
    expect(names.indexOf('stratawp:tokens-source')).toBeGreaterThan(-1)
    expect(names.indexOf('stratawp:tokens-source')).toBeLessThan(names.indexOf('stratawp:tokens'))
  })

  it('writes the palette into theme.json before the build and keeps the other keys', async () => {
    const root = theme({ 'color.json': COLOR })
    await viteBuild(root, [strataWPTokenSource({ dir: 'tokens', themeJson: 'theme.json' })])
    const text = readFileSync(join(root, 'theme.json'), 'utf8')
    expect(JSON.parse(text).settings.color.palette).toEqual([
      { name: 'Base', slug: 'base', color: '#ffffff' },
      { name: 'Gray', slug: 'gray', color: '#999999' },
    ])
    expect(text).toContain('\n    "custom": { "keep": "me" }\n')
  })

  it('feeds the tokens output step, so dist/tokens.css has the generated colors', async () => {
    const root = theme({ 'color.json': COLOR })
    await viteBuild(root, [
      strataWPTokenSource({ dir: 'tokens', themeJson: 'theme.json' }),
      ...strataWP({ tokens: true }).filter((p) => p.name === 'stratawp:tokens'),
    ])
    const css = readFileSync(join(root, 'dist/tokens.css'), 'utf8')
    expect(css).toContain('--wp--preset--color--gray: #999999;')
  })

  it('fails the build on a broken token file and leaves theme.json alone', async () => {
    const root = theme({ 'color.json': '{ "color": ' })
    await expect(
      viteBuild(root, [strataWPTokenSource({ dir: 'tokens', themeJson: 'theme.json' })])
    ).rejects.toThrow(/tokens\/color\.json: not valid JSON/)
    expect(readFileSync(join(root, 'theme.json'), 'utf8')).toBe(THEME_JSON)
  })

  it('reports contrast warnings and what changed', () => {
    const root = theme({ 'color.json': COLOR })
    const report = reporter()
    generateThemeTokens(root, { dir: 'tokens', themeJson: 'theme.json' }, report)
    expect(report.warn).toHaveBeenCalledWith(
      'tokens: contrast "gray" on "base" is 2.84:1, below WCAG AA 4.5:1 for text'
    )
    expect(report.info).toHaveBeenCalledWith('tokens: updated settings.color.palette in theme.json')
    expect(report.error).not.toHaveBeenCalled()
  })

  it('warns and does nothing without a token folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'stratawp-token-source-'))
    writeFileSync(join(root, 'theme.json'), THEME_JSON)
    const report = reporter()
    expect(generateThemeTokens(root, { dir: 'tokens', themeJson: 'theme.json' }, report)).toBeNull()
    expect(report.warn).toHaveBeenCalledWith(
      'tokens: tokens/ not found, theme.json presets not generated'
    )
  })
})
