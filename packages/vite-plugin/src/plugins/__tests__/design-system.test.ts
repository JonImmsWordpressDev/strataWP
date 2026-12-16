import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { strataWPDesignSystem, loadTailwindPostcssPlugins } from '../design-system'

function fakePackage(root: string, name: string, marker: string): void {
  const dir = path.join(root, 'node_modules', ...name.split('/'))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name, version: '0.0.0', type: 'module', main: 'index.js' })
  )
  fs.writeFileSync(
    path.join(dir, 'index.js'),
    `const plugin = () => ({ postcssPlugin: '${marker}' })\nplugin.postcss = true\nplugin.marker = '${marker}'\nexport default plugin\n`
  )
}

const markers = (plugins: unknown[] | null) =>
  (plugins ?? []).map((p) => (p as { marker: string }).marker)

async function runConfig(root: string): Promise<any> {
  const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root)
  try {
    const plugin = strataWPDesignSystem({ enabled: true, framework: 'tailwind' })
    return await (plugin.config as () => Promise<unknown>)()
  } finally {
    cwd.mockRestore()
  }
}

describe('strataWPDesignSystem Tailwind loading', () => {
  let root: string
  let warn: { mockRestore(): void }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-ds-'))
    fs.writeFileSync(path.join(root, 'package.json'), '{"name":"theme","private":true}')
    fs.writeFileSync(path.join(root, 'tailwind.config.js'), 'export default {}')
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warn.mockRestore()
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('loads @tailwindcss/postcss (Tailwind 4) from the theme when installed', async () => {
    fakePackage(root, '@tailwindcss/postcss', 'tw4')
    fakePackage(root, 'tailwindcss', 'tw3')

    expect(markers(await loadTailwindPostcssPlugins(root))).toEqual(['tw4'])

    const result = await runConfig(root)
    expect(markers(result.css.postcss.plugins)).toEqual(['tw4'])
    expect(warn).not.toHaveBeenCalled()
  })

  it('falls back to tailwindcss plus autoprefixer (Tailwind 3)', async () => {
    fakePackage(root, 'tailwindcss', 'tw3')
    fakePackage(root, 'autoprefixer', 'ap')

    expect(markers(await loadTailwindPostcssPlugins(root))).toEqual(['tw3', 'ap'])
  })

  it('warns and adds nothing when Tailwind is not installed', async () => {
    expect(await loadTailwindPostcssPlugins(root)).toBeNull()
    expect(await runConfig(root)).toEqual({})
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('dependencies not found'))
  })

  it('leaves PostCSS to the theme when it has a PostCSS config', async () => {
    fakePackage(root, '@tailwindcss/postcss', 'tw4')
    fs.writeFileSync(path.join(root, 'postcss.config.mjs'), 'export default { plugins: {} }')

    expect(await runConfig(root)).toEqual({})
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('strataWPUnoPreset', () => {
  it('has no RegExp safelist entries, which UnoCSS cannot generate (s.trim is not a function)', async () => {
    const { strataWPUnoPreset } = await import('../../integrations/unocss-preset')
    for (const entry of strataWPUnoPreset.safelist ?? []) {
      expect(entry).not.toBeInstanceOf(RegExp)
    }
  })
})
