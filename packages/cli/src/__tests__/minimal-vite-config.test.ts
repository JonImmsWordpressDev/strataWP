import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { buildMinimalViteConfig } from '../minimal-files'

const here = path.dirname(fileURLToPath(import.meta.url))
const pluginDir = path.resolve(here, '../../../vite-plugin')
const viteDir = path.dirname(
  createRequire(path.join(pluginDir, 'package.json')).resolve('vite/package.json')
)

/**
 * Type-checks a scaffolded vite.config.ts against the vite-plugin's source
 * types, so an option the plugin no longer accepts fails here.
 * `@vitejs/plugin-react` and `@unocss/vite` are stubbed: only the StrataWP options are under test.
 */
function diagnosticsFor(source: string): string[] {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minimal-vite-config-'))
  try {
    const file = path.join(dir, 'vite.config.ts')
    const reactStub = path.join(dir, 'plugin-react.d.ts')
    const unoStub = path.join(dir, 'unocss-vite.d.ts')
    fs.writeFileSync(file, source)
    fs.writeFileSync(
      reactStub,
      "import type { Plugin } from 'vite'\nexport default function react(): Plugin[]\n"
    )
    fs.writeFileSync(
      unoStub,
      "import type { Plugin } from 'vite'\nexport default function UnoCSS(): Plugin[]\n"
    )
    const program = ts.createProgram([file], {
      noEmit: true,
      strict: true,
      skipLibCheck: true,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      types: [],
      baseUrl: dir,
      paths: {
        vite: [viteDir],
        '@vitejs/plugin-react': [reactStub],
        '@unocss/vite': [unoStub],
        '@stratawp/vite-plugin': [path.join(pluginDir, 'src/index.ts')],
      },
    })
    return ts
      .getPreEmitDiagnostics(program, program.getSourceFile(file))
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

describe('minimal template vite.config.ts', () => {
  it.each(['vanilla', 'tailwind', 'unocss'])('type-checks with %s', (framework) => {
    expect(diagnosticsFor(buildMinimalViteConfig('my-theme', framework))).toEqual([])
  })

  it('fails the check for an option the plugin does not accept', () => {
    const config = buildMinimalViteConfig('my-theme', 'vanilla').replace(
      'phpHmr: {',
      'performance: { lazyLoading: { enabled: true } },\n      phpHmr: {'
    )
    expect(diagnosticsFor(config).join('\n')).toContain('lazyLoading')
  })

  it('adds the UnoCSS Vite plugin only for unocss', () => {
    expect(buildMinimalViteConfig('my-theme', 'unocss')).toContain('UnoCSS(),')
    expect(buildMinimalViteConfig('my-theme', 'tailwind')).not.toContain('UnoCSS')
    expect(buildMinimalViteConfig('my-theme', 'vanilla')).not.toContain('UnoCSS')
  })

  it('sets the block namespace to the theme slug', () => {
    expect(buildMinimalViteConfig('my-theme', 'vanilla')).toContain("namespace: 'my-theme'")
  })
})
