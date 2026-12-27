import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs-extra'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import AdmZip from 'adm-zip'
import { CORE_AUTOLOADER_PHP } from '../utils/core-package'
import {
  otherVendorPackages,
  buildManifest,
  bundleContrastCheck,
  collectBundleFiles,
  coreInstallNeeded,
  createBundle,
  registeredBlockNames,
  shouldBundle,
  themeSlug,
  themeVersion,
} from '../commands/bundle'

describe('shouldBundle', () => {
  it.each([
    'style.css',
    'theme.json',
    'functions.php',
    'index.php',
    'screenshot.png',
    'readme.txt',
    'inc/Components/Foo.php',
    'inc/blocks-generated.php',
    'templates/index.html',
    'parts/header.html',
    'patterns/hero.php',
    'styles/dark.json',
    'assets/fonts/inter.woff2',
    'languages/strata-basic.pot',
    'dist/js/main.abc123.js',
    'dist/css/main.abc123.css',
    'dist/.vite/manifest.json',
    'dist/blocks/hero/block.json',
    'vendor/stratawp/core/autoload.php',
    'vendor/stratawp/core/composer.json',
    'vendor/stratawp/core/src/Theme.php',
    'vendor/stratawp/core/src/Components/Assets.php',
  ])('includes %s', (rel) => {
    expect(shouldBundle(rel)).toBe(true)
  })

  it.each([
    'src/js/main.ts',
    'src/blocks/hero/block.json',
    'node_modules/vite/package.json',
    'dist/js/main.abc123.js.map',
    'dist/css/main.abc123.css.map',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'composer.json',
    'composer.lock',
    'vite.config.ts',
    'tsconfig.json',
    'phpcs.xml.dist',
    'playwright.smoke.config.ts',
    'README.md',
    '.env',
    '.gitignore',
    '.ai/agent-state.md',
    'inc/.DS_Store',
    'assets/.cache/x.png',
    'dist/.tmp/x.js',
    '__tests__/theme.test.ts',
    'inc/__tests__/x.php',
    'e2e/a11y.spec.ts',
    'assets/js/widget.test.js',
    'vendor/autoload.php',
    'vendor/composer/autoload_real.php',
    'vendor/acme/lib/src/Lib.php',
    'vendor/stratawp/core/tests/ThemeTest.php',
    'vendor/stratawp/core/phpunit.xml',
    'vendor/stratawp/core/composer.lock',
    '../outside.php',
  ])('excludes %s', (rel) => {
    expect(shouldBundle(rel)).toBe(false)
  })

  it('accepts Windows separators', () => {
    expect(shouldBundle('inc\\Components\\Foo.php')).toBe(true)
    expect(shouldBundle('src\\js\\main.ts')).toBe(false)
  })
})

describe('themeSlug and themeVersion', () => {
  const style = `/*\nTheme Name: StrataWP Basic Theme\nVersion: 1.4.0\nText Domain: strata-basic\n*/`

  it('reads the Text Domain and Version headers', () => {
    expect(themeSlug(style, 'basic-theme')).toBe('strata-basic')
    expect(themeVersion(style)).toBe('1.4.0')
  })

  it('falls back to the folder name without a usable Text Domain', () => {
    expect(themeSlug('/* Theme Name: X */', 'my-theme')).toBe('my-theme')
    expect(themeSlug('/*\nText Domain: ../evil\n*/', 'my-theme')).toBe('my-theme')
    expect(themeSlug(null, 'my-theme')).toBe('my-theme')
    expect(themeVersion(null)).toBeNull()
  })
})

describe('buildManifest', () => {
  it('sorts files by path and keeps the metadata', () => {
    const manifest = buildManifest(
      'strata-basic',
      '1.0.0',
      [
        { path: 'style.css', size: 2, sha256: 'b' },
        { path: 'dist/js/main.js', size: 1, sha256: 'a' },
      ],
      '2026-12-14T00:00:00.000Z'
    )
    expect(manifest).toEqual({
      theme: 'strata-basic',
      version: '1.0.0',
      createdAt: '2026-12-14T00:00:00.000Z',
      files: [
        { path: 'dist/js/main.js', size: 1, sha256: 'a' },
        { path: 'style.css', size: 2, sha256: 'b' },
      ],
    })
  })
})

describe('createBundle', () => {
  let root: string
  let theme: string
  let core: string

  const write = async (rel: string, content = rel) => {
    await fs.outputFile(path.join(theme, rel), content)
  }

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-bundle-'))
    theme = path.join(root, 'basic-theme')
    core = path.join(root, 'core')

    await write('style.css', '/*\nTheme Name: Basic\nVersion: 2.0.0\nText Domain: strata-basic\n*/')
    for (const rel of [
      'theme.json',
      'functions.php',
      'index.php',
      'screenshot.png',
      'inc/blocks-generated.php',
      'templates/index.html',
      'parts/header.html',
      'patterns/hero.php',
      'assets/images/logo.svg',
      'dist/.vite/manifest.json',
      'dist/js/main.abc.js',
      'dist/js/main.abc.js.map',
      'src/js/main.ts',
      'node_modules/vite/index.js',
      'package.json',
      'vite.config.ts',
      '.env',
      '__tests__/x.test.ts',
      'vendor/autoload.php',
      'vendor/acme/lib/Lib.php',
    ]) {
      await write(rel)
    }

    await write('functions.php', '<?php\nuse StrataWP\\Theme;')

    // Composer path repositories symlink the package into vendor/.
    await fs.outputFile(path.join(core, 'autoload.php'), '<?php // core autoload')
    await fs.outputFile(path.join(core, 'src', 'Theme.php'), '<?php // Theme')
    await fs.outputFile(path.join(core, 'tests', 'ThemeTest.php'), '<?php // test')
    await fs.outputFile(path.join(core, 'phpunit.xml'), '<phpunit/>')
    await fs.ensureDir(path.join(theme, 'vendor', 'stratawp'))
    await fs.symlink(core, path.join(theme, 'vendor', 'stratawp', 'core'), 'dir')
  })

  afterEach(async () => {
    await fs.remove(root)
  })

  it('collects only production files, following the core symlink', async () => {
    expect(await collectBundleFiles(theme)).toEqual([
      'assets/images/logo.svg',
      'dist/.vite/manifest.json',
      'dist/js/main.abc.js',
      'functions.php',
      'inc/blocks-generated.php',
      'index.php',
      'parts/header.html',
      'patterns/hero.php',
      'screenshot.png',
      'style.css',
      'templates/index.html',
      'theme.json',
      'vendor/stratawp/core/autoload.php',
      'vendor/stratawp/core/src/Theme.php',
    ])
  })

  it('bundles none of the files an agent writes while building a site', async () => {
    const before = await collectBundleFiles(theme)
    for (const rel of [
      '.wp-env.json',
      '.wp-env.override.json',
      'HANDOFF.md',
      'AGENTS.md',
      '.aiignore',
      '.ai/site-brief.md',
      '.ai/site-seed.sh',
      '.ai/scratch.php',
      '.stratawp/screenshots/screenshot.png',
      'CLAUDE.md',
      'GEMINI.md',
      '.cursor/rules/theme.mdc',
      '.windsurf/rules/theme.md',
      '.github/copilot-instructions.md',
      // Inside folders that are copied whole.
      'inc/CLAUDE.md',
      'assets/AGENTS.md',
      'templates/HANDOFF.md',
      'CLAUDE.local.md',
      'inc/CLAUDE.local.md',
      'assets/claude.LOCAL.md',
      'inc/Copilot-Instructions.md',
      '.mcp.json',
      'inc/.mcp.json',
    ]) {
      await write(rel)
    }

    expect(await collectBundleFiles(theme)).toEqual(before)

    const result = await createBundle(theme, path.join(root, 'out'), { zip: true })
    const zipped = new AdmZip(result.zipPath!).getEntries().map((entry) => entry.entryName)
    expect(
      zipped.filter((name) =>
        /\.ai|wp-env|mcp|copilot|HANDOFF|AGENTS|CLAUDE|GEMINI|cursor|windsurf/i.test(name)
      )
    ).toEqual([])
  })

  it('leaves out dist/blocks folders the block registration does not list', async () => {
    await write(
      'inc/blocks-generated.php',
      "<?php\n// Generated by @stratawp/vite-plugin. Do not edit.\nreturn array( 'hero' );\n"
    )
    await write('dist/blocks/hero/block.json')
    await write('dist/blocks/hero/index.js')
    await write('dist/blocks/deleted/block.json')
    await write('dist/blocks/deleted/render.php')

    const files = await collectBundleFiles(theme)
    expect(files).toContain('dist/blocks/hero/block.json')
    expect(files).toContain('dist/blocks/hero/index.js')
    expect(files.filter((rel) => rel.startsWith('dist/blocks/deleted/'))).toEqual([])

    const result = await createBundle(theme, path.join(root, 'out'), { zip: true })
    expect(await fs.pathExists(path.join(result.themeOut, 'dist/blocks/deleted'))).toBe(false)
    const zipped = new AdmZip(result.zipPath!).getEntries().map((entry) => entry.entryName)
    expect(zipped.some((name) => name.includes('dist/blocks/deleted/'))).toBe(false)
    expect(zipped.some((name) => name.endsWith('dist/blocks/hero/block.json'))).toBe(true)
  })

  it('keeps every dist/blocks folder when the registration is not a block list', async () => {
    await write('inc/blocks-generated.php', '<?php\nfunction register_blocks() {}\n')
    await write('dist/blocks/hero/block.json')

    expect(await collectBundleFiles(theme)).toContain('dist/blocks/hero/block.json')
  })

  it('copies the files, writes a SHA-256 manifest and a zip', async () => {
    const out = path.join(root, 'out')
    const result = await createBundle(theme, out, { zip: true })

    expect(result.slug).toBe('strata-basic')
    expect(result.themeOut).toBe(path.join(out, 'strata-basic'))
    expect(result.skippedVendor).toEqual(['acme/lib'])

    const copied = await fs.readFile(
      path.join(out, 'strata-basic', 'vendor/stratawp/core/src/Theme.php'),
      'utf8'
    )
    expect(copied).toBe('<?php // Theme')
    expect(await fs.pathExists(path.join(out, 'strata-basic', 'src'))).toBe(false)
    expect(await fs.pathExists(path.join(out, 'strata-basic', 'dist/js/main.abc.js.map'))).toBe(
      false
    )

    const manifest = await fs.readJson(path.join(out, 'bundle-manifest.json'))
    expect(manifest.theme).toBe('strata-basic')
    expect(manifest.version).toBe('2.0.0')
    expect(manifest.files).toHaveLength(14)
    const style = manifest.files.find((f: { path: string }) => f.path === 'style.css')
    const styleBytes = await fs.readFile(path.join(theme, 'style.css'))
    expect(style.sha256).toBe(crypto.createHash('sha256').update(styleBytes).digest('hex'))
    expect(style.size).toBe(styleBytes.length)

    const entries = new AdmZip(path.join(out, 'strata-basic.zip'))
      .getEntries()
      .filter((e) => !e.isDirectory)
      .map((e) => e.entryName)
      .sort()
    expect(entries).toEqual(
      manifest.files.map((f: { path: string }) => `strata-basic/${f.path}`).sort()
    )
  })

  it('replaces an earlier bundle instead of merging into it', async () => {
    const out = path.join(root, 'out')
    await fs.outputFile(path.join(out, 'strata-basic', 'stale.php'), 'old')
    await createBundle(theme, out)
    expect(await fs.pathExists(path.join(out, 'strata-basic', 'stale.php'))).toBe(false)
  })

  it('refuses an output folder that would be bundled or is the theme', async () => {
    await expect(createBundle(theme, theme)).rejects.toThrow(/--out/)
    await expect(createBundle(theme, path.join(theme, 'dist', 'bundle'))).rejects.toThrow(/--out/)
  })

  it('keeps the vendored core autoloader as it is', async () => {
    const out = path.join(root, 'out')
    await createBundle(theme, out)
    expect(
      await fs.readFile(path.join(out, 'strata-basic', 'vendor/stratawp/core/autoload.php'), 'utf8')
    ).toBe('<?php // core autoload')
  })

  it('writes the Composer-free autoloader when Composer installed a core without one', async () => {
    // Composer installs of core v2.5.0 and earlier have src/ but no autoload.php.
    await fs.remove(path.join(core, 'autoload.php'))
    const out = path.join(root, 'out')
    const result = await createBundle(theme, out)

    const autoloader = path.join(out, 'strata-basic', 'vendor/stratawp/core/autoload.php')
    expect(await fs.readFile(autoloader, 'utf8')).toBe(CORE_AUTOLOADER_PHP)
    const entry = result.files.find((f) => f.path === 'vendor/stratawp/core/autoload.php')
    expect(entry).toEqual({
      path: 'vendor/stratawp/core/autoload.php',
      size: Buffer.byteLength(CORE_AUTOLOADER_PHP),
      sha256: crypto.createHash('sha256').update(CORE_AUTOLOADER_PHP).digest('hex'),
    })
    const manifest = await fs.readJson(result.manifestPath)
    expect(manifest.files).toContainEqual(entry)
  })

  it('refuses a theme without a build or without vendored core', async () => {
    await fs.remove(path.join(theme, 'dist', '.vite'))
    await expect(createBundle(theme, path.join(root, 'out'))).rejects.toThrow(
      /build the theme first/
    )
    await write('dist/.vite/manifest.json')
    await fs.remove(path.join(theme, 'vendor', 'stratawp', 'core'))
    await expect(createBundle(theme, path.join(root, 'out'))).rejects.toThrow(
      /vendor\/stratawp\/core/
    )
  })
})

describe('registeredBlockNames', () => {
  it('reads the data-format block list', () => {
    const php =
      "<?php\n// Generated by @stratawp/vite-plugin. Do not edit.\nreturn array( 'cta', 'hero' );\n"
    expect(registeredBlockNames(php)).toEqual(new Set(['cta', 'hero']))
  })

  it('reads an empty list', () => {
    expect(registeredBlockNames('<?php\nreturn array();\n')).toEqual(new Set())
  })

  it('returns null for the old function format or anything it cannot read', () => {
    expect(registeredBlockNames('<?php\nfunction register_blocks() {}\n')).toBeNull()
    expect(registeredBlockNames('<?php\nreturn array( $name );\n')).toBeNull()
    expect(registeredBlockNames('inc/blocks-generated.php')).toBeNull()
  })
})

describe('coreInstallNeeded', () => {
  let theme: string

  beforeEach(async () => {
    theme = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-core-install-'))
  })

  afterEach(async () => {
    await fs.remove(theme)
  })

  it('is needed when composer.json requires stratawp/core and vendor/ has no core', async () => {
    await fs.writeJson(path.join(theme, 'composer.json'), {
      require: { php: '>=8.1', 'stratawp/core': '^2.5' },
    })
    expect(await coreInstallNeeded(theme)).toBe(true)

    await fs.outputFile(path.join(theme, 'vendor/stratawp/core/src/Theme.php'), '<?php')
    expect(await coreInstallNeeded(theme)).toBe(false)
  })

  it('is not needed when composer.json does not require core, or is missing', async () => {
    expect(await coreInstallNeeded(theme)).toBe(false)
    await fs.writeJson(path.join(theme, 'composer.json'), { require: { php: '>=8.1' } })
    expect(await coreInstallNeeded(theme)).toBe(false)
  })
})

describe('bundleContrastCheck', () => {
  let dir: string
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-bundle-contrast-'))
    await fs.writeJson(path.join(dir, 'theme.json'), {
      version: 3,
      settings: { color: { palette: [] } },
      styles: {
        color: {
          text: 'var(--wp--preset--color--gray)',
          background: 'var(--wp--preset--color--base)',
        },
      },
    })
  })
  afterEach(async () => {
    await fs.remove(dir)
  })

  const tokens = (gray: string) =>
    fs.outputJson(path.join(dir, 'tokens/color.json'), {
      color: { $type: 'color', base: { $value: '#ffffff' }, gray: { $value: gray } },
    })

  it('blocks a failing pair from theme.json styles, even outside CI', async () => {
    await tokens('#999999')
    const result = bundleContrastCheck(dir, {})
    expect(result.blocking).toBe(true)
    expect(result.failures.map((f) => f.message)).toEqual([
      'contrast styles.color "gray" on "base" is 2.84:1, below WCAG AA 4.5:1 for text',
    ])
    // Check mode: theme.json is not rewritten.
    expect((await fs.readJson(path.join(dir, 'theme.json'))).settings.color.palette).toEqual([])
  })

  it('reports without blocking under STRATAWP_CONTRAST=warn', async () => {
    await tokens('#999999')
    const result = bundleContrastCheck(dir, { STRATAWP_CONTRAST: 'warn' })
    expect(result.blocking).toBe(false)
    expect(result.failures).toHaveLength(1)
  })

  it('passes a theme whose pairs meet AA, and skips a theme without tokens/', async () => {
    expect(bundleContrastCheck(dir, {})).toEqual({ failures: [], blocking: false })
    await tokens('#333333')
    expect(bundleContrastCheck(dir, {})).toEqual({ failures: [], blocking: false })
  })
})

describe('otherVendorPackages', () => {
  it('leaves out packages Composer installed for development only', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-vendor-'))
    try {
      for (const name of ['acme/lib', 'squizlabs/php_codesniffer', 'stratawp/core']) {
        await fs.ensureDir(path.join(dir, 'vendor', name))
      }
      await fs.outputJson(path.join(dir, 'vendor/composer/installed.json'), {
        packages: [],
        dev: true,
        'dev-package-names': ['squizlabs/php_codesniffer'],
      })
      expect(await otherVendorPackages(dir)).toEqual(['acme/lib'])
    } finally {
      await fs.remove(dir)
    }
  })
})
