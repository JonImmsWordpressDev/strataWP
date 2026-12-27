import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'fs-extra'
import path from 'path'
import os from 'os'
import { fileURLToPath } from 'url'
import stylelint from 'stylelint'
import stylelintConfig from '@stratawp/stylelint-config'
import { execFileSync } from 'child_process'
import { composerPackageName, customizeTheme, type ThemeConfig } from '../customize-theme.js'
import { SKIP_DIRS } from '../utils/theme-tokens.js'
import { CORE_CONSTRAINT, CORE_ON_PACKAGIST, CORE_PACKAGE } from '../utils/core-package.js'

/**
 * End-to-end regression test for issue #31: a scaffolded theme must use the
 * user's slug as its only text domain / namespace token. Runs customizeTheme
 * against a real copy of the bundled basic-theme template, exactly as the
 * create-stratawp flow does.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const templatePath = path.join(__dirname, '..', '..', 'templates', 'basic-theme')
const corePackagePath = path.join(__dirname, '..', '..', '..', 'core')

const hasPhp = (() => {
  try {
    execFileSync('php', ['-v'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

/** A PHP array literal of single-quoted strings. */
function phpArray(map: Record<string, string>): string {
  const quote = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
  return `[ ${Object.entries(map)
    .map(([k, v]) => `${quote(k)} => ${quote(v)}`)
    .join(', ')} ]`
}

async function collectFilesContaining(dir: string, tokens: string[]): Promise<string[]> {
  const offenders: string[] = []
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        offenders.push(...(await collectFilesContaining(fullPath, tokens)))
      }
    } else if (entry.name !== 'screenshot.png') {
      const content = await fs.readFile(fullPath, 'utf-8')
      for (const token of tokens) {
        if (content.includes(token)) {
          offenders.push(`${fullPath}: ${token}`)
        }
      }
    }
  }
  return offenders
}

describe('customizeTheme', () => {
  let themePath: string

  const config: ThemeConfig = {
    name: 'Issue 31 Theme',
    slug: 'issue31-theme',
    description: 'Regression test theme',
    author: 'Test',
    template: 'basic',
    cssFramework: 'unocss',
  }

  beforeAll(async () => {
    const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-create-'))
    themePath = path.join(parent, config.slug)
    await fs.copy(templatePath, themePath, {
      filter: (src) => !src.split(path.sep).some((part) => SKIP_DIRS.has(part)),
    })
    await customizeTheme(themePath, config)
  })

  afterAll(async () => {
    await fs.remove(path.dirname(themePath))
  })

  it('stamps the slug as the Text Domain in style.css', async () => {
    const styleCss = await fs.readFile(path.join(themePath, 'style.css'), 'utf-8')
    expect(styleCss).toMatch(/^Text Domain: issue31-theme$/m)
  })

  it('uses the slug in functions.php i18n calls', async () => {
    const functionsPhp = await fs.readFile(path.join(themePath, 'functions.php'), 'utf-8')
    expect(functionsPhp).toContain("'issue31-theme'")
  })

  it('leaves no template token anywhere in the scaffolded theme', async () => {
    const offenders = await collectFilesContaining(themePath, ['strata-basic', 'strata_basic'])
    expect(offenders).toEqual([])
  })

  it('opens the README with this theme, not the template it came from', async () => {
    const readme = await fs.readFile(path.join(themePath, 'README.md'), 'utf-8')
    expect(readme.split('\n').slice(0, 5)).toEqual([
      '# Issue 31 Theme',
      '',
      'Regression test theme',
      '',
      'A block theme built with [StrataWP](https://github.com/JonImmsWordpressDev/strataWP).',
    ])
    expect(readme).not.toContain('showcasing')
    expect(readme).toContain('issue31-theme/\n├── theme.json')
    expect(readme).not.toContain('your-theme/')
  })

  it('namespaces the bundled block under the slug', async () => {
    const blockJson = await fs.readJson(path.join(themePath, 'src/blocks/hero/block.json'))
    expect(blockJson.name).toBe('issue31-theme/hero')
  })

  describe('quality gate dependencies', () => {
    const GATE_PACKAGES = [
      '@stratawp/vite-plugin',
      '@stratawp/stylelint-config',
      '@stratawp/testing',
      '@stratawp/theme-review',
    ]

    it.each(GATE_PACKAGES)('pins %s from templateDependencies', async (name) => {
      const cliPkg = await fs.readJson(path.join(__dirname, '..', '..', 'package.json'))
      const pkg = await fs.readJson(path.join(themePath, 'package.json'))
      // A missing templateDependencies key silently falls back to 'latest'.
      expect(cliPkg.templateDependencies[name]).toBeTruthy()
      expect(pkg.devDependencies[name]).toBe(cliPkg.templateDependencies[name])
      expect(pkg.devDependencies[name]).not.toMatch(/^workspace:/)
      expect(pkg.devDependencies[name]).not.toBe('latest')
    })

    it('pins @stratawp/cli to the exact version that made the theme', async () => {
      const cliPkg = await fs.readJson(path.join(__dirname, '..', '..', 'package.json'))
      const pkg = await fs.readJson(path.join(themePath, 'package.json'))
      expect(pkg.devDependencies['@stratawp/cli']).toBe(cliPkg.version)
      expect(pkg.stratawp.createdWith).toBe(cliPkg.version)
    })

    it('scaffolded themes run the theme review cleanly (zero errors)', async () => {
      const { reviewTheme } = await import('@stratawp/theme-review')
      const report = reviewTheme(themePath)
      expect(report.summary.errors).toBe(0)
      // The CLI templates are pure block themes.
      expect(report.themeType).toBe('block')
      expect(report.typeSource).toBe('detected')

      // Negative control on a copy: the rules must demonstrably run on a
      // scaffolded directory, so removing readme.txt has to surface a finding.
      const copy = path.join(path.dirname(themePath), 'review-control')
      await fs.copy(themePath, copy, {
        filter: (src) => !src.split(path.sep).some((part) => SKIP_DIRS.has(part)),
      })
      await fs.remove(path.join(copy, 'readme.txt'))
      const control = reviewTheme(copy)
      expect(control.findings.map((f) => f.message)).toContain('readme.txt is missing')
    })
  })

  it('scaffolds CSS that passes the shipped Stylelint preset', async () => {
    const result = await stylelint.lint({
      files: path.join(themePath, 'src/**/*.{css,scss}'),
      config: stylelintConfig,
      configBasedir: themePath,
      ignorePattern: ['**/dist/**', '**/vendor/**', '**/node_modules/**'],
    })
    expect(result.results.length).toBeGreaterThan(0)
    const problems = result.results.flatMap((r) =>
      r.warnings.map((w) => `${path.relative(themePath, r.source ?? '')}: ${w.rule}`)
    )
    expect(problems).toEqual([])
  })
})

describe.each(['basic', 'advanced', 'store'] as const)(
  'customizeTheme readme.txt (%s)',
  (template) => {
    let parent: string
    let themePath: string

    const config: ThemeConfig = {
      name: 'Acme Studio Theme',
      slug: 'acme-studio',
      description: 'A custom description for the readme test',
      author: 'Ada Lovelace',
      template,
      cssFramework: 'vanilla',
    }

    beforeAll(async () => {
      parent = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-readme-'))
      themePath = path.join(parent, config.slug)
      await fs.copy(path.join(__dirname, '..', '..', 'templates', `${template}-theme`), themePath, {
        filter: (src) => !src.split(path.sep).some((part) => SKIP_DIRS.has(part)),
      })
      await customizeTheme(themePath, config)
    })

    afterAll(async () => {
      await fs.remove(parent)
    })

    it('rewrites the title, description, contributors and copyright name', async () => {
      const readme = await fs.readFile(path.join(themePath, 'readme.txt'), 'utf-8')
      expect(readme).toMatch(/^=== Acme Studio Theme ===$/m)
      expect(readme).toMatch(/^Contributors: adalovelace$/m)
      expect(readme).toMatch(/^Tags:.*\n\nA custom description for the readme test\n/m)
      expect(readme).toMatch(/^Acme Studio Theme is distributed under the terms/m)
    })

    it('leaves the compatibility and license headers equal to style.css', async () => {
      const readme = await fs.readFile(path.join(themePath, 'readme.txt'), 'utf-8')
      const style = await fs.readFile(path.join(themePath, 'style.css'), 'utf-8')
      for (const field of [
        'Requires at least',
        'Tested up to',
        'Requires PHP',
        'License',
        'License URI',
      ]) {
        const value = style.match(new RegExp(`^${field}:\\s*(.+)$`, 'm'))?.[1]?.trim()
        expect(value).toBeTruthy()
        expect(readme).toContain(`\n${field}: ${value}\n`)
      }
    })
  }
)

describe('customizeTheme without a readme.txt', () => {
  it('does not fail on templates that lack one', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-noreadme-'))
    try {
      await fs.writeFile(path.join(dir, 'style.css'), '/*\nTheme Name: X\n*/\n')
      await expect(
        customizeTheme(dir, {
          name: 'Y',
          slug: 'y',
          description: 'd',
          author: 'a',
          template: 'minimal',
          cssFramework: 'vanilla',
        })
      ).resolves.toBeUndefined()
    } finally {
      await fs.remove(dir)
    }
  })
})

const SPECIAL_NAMES = ['Acme & Sons (Pty) Ltd.', "Cost $& $' Co"]
const TEMPLATES = ['basic', 'advanced', 'store'] as const
const CASES = TEMPLATES.flatMap((template) =>
  SPECIAL_NAMES.map((name) => [template, name] as const)
)

async function scaffold(template: (typeof TEMPLATES)[number], overrides: Partial<ThemeConfig>) {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-special-'))
  const themePath = path.join(parent, 'acme-sons')
  await fs.copy(path.join(__dirname, '..', '..', 'templates', `${template}-theme`), themePath, {
    filter: (src) => !src.split(path.sep).some((part) => SKIP_DIRS.has(part)),
  })
  await customizeTheme(themePath, {
    name: 'Acme',
    slug: 'acme-sons',
    description: 'Costs $& more, $1 and \'quotes\' "dq" $$',
    author: 'Zoë Ünal-Smith',
    template,
    cssFramework: 'vanilla',
    ...overrides,
  })
  return { parent, themePath }
}

// `pnpm dlx @wordpress/env start` in a scaffolded theme must boot it as it is, so the
// rewrite of the template's slug token must leave the companion plugin path alone.
describe('the scaffolded .wp-env.json', () => {
  const local = { WP_ENVIRONMENT_TYPE: 'local' }
  const companion = './node_modules/@stratawp/cli/templates/plugins/strata-advanced-content'

  it.each([
    ['basic', { themes: ['.'], config: local }],
    ['advanced', { themes: ['.'], plugins: [companion], config: local }],
    [
      'store',
      {
        themes: ['.'],
        plugins: ['https://downloads.wordpress.org/plugin/woocommerce.latest-stable.zip'],
        config: { ...local, WP_MEMORY_LIMIT: '512M' },
      },
    ],
  ] as const)('is right for the %s theme', async (template, expected) => {
    const { parent, themePath } = await scaffold(template, {})
    try {
      expect(await fs.readJson(path.join(themePath, '.wp-env.json'))).toEqual(expected)
    } finally {
      await fs.remove(parent)
    }
  })

  it('maps a companion plugin the CLI package ships', async () => {
    const inPackage = companion.replace('./node_modules/@stratawp/cli/', '')
    expect(await fs.pathExists(path.join(__dirname, '..', '..', inPackage))).toBe(true)
  })
})

describe.each(CASES)('customizeTheme special characters (%s, %s)', (template, name) => {
  const description = 'Costs $& more, $1 and \'quotes\' "dq" $$'
  const author = 'Zoë Ünal-Smith'
  let parent: string
  let themePath: string

  beforeAll(async () => {
    ;({ parent, themePath } = await scaffold(template, { name, description, author }))
  })

  afterAll(async () => {
    await fs.remove(parent)
  })

  it('writes name, description and author verbatim to style.css, readme.txt and README.md', async () => {
    const style = await fs.readFile(path.join(themePath, 'style.css'), 'utf-8')
    const readme = await fs.readFile(path.join(themePath, 'readme.txt'), 'utf-8')
    const readmeMd = await fs.readFile(path.join(themePath, 'README.md'), 'utf-8')
    expect(style).toContain(`\nTheme Name: ${name}\n`)
    expect(style).toContain(`\nDescription: ${description}\n`)
    expect(style).toContain(`\nAuthor: ${author}\n`)
    expect(readme).toContain(`=== ${name} ===`)
    expect(readme).toContain(`\n\n${description}\n`)
    expect(readme).toContain(`\n${name} is distributed under`)
    expect(readmeMd).toMatch(new RegExp(`^# ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'))
    // The non-ASCII characters drop out of the slug rather than leaking in.
    expect(readme).toMatch(/^Contributors: zonal-smith$/m)
  })
})

describe.each(['', '日本語'])('customizeTheme with unusable author %j', (author) => {
  let parent: string
  let themePath: string

  beforeAll(async () => {
    ;({ parent, themePath } = await scaffold('basic', { author }))
  })

  afterAll(async () => {
    await fs.remove(parent)
  })

  it('replaces the Contributors line with a placeholder', async () => {
    const readme = await fs.readFile(path.join(themePath, 'readme.txt'), 'utf-8')
    expect(readme).toMatch(/^Contributors: yourname$/m)
  })
})

// The templates are generated from the monorepo's examples, which name their
// own author. None of it may reach a theme someone else scaffolds.
const TEMPLATE_AUTHOR = [
  'Jon Imms',
  'jonimms',
  'Author URI: https://github.com/JonImmsWordpressDev',
]

describe.each(TEMPLATES)("customizeTheme never keeps the %s template's author", (template) => {
  it.each([
    ['no author', '', 'Your Name', 'yourname'],
    ['an author', 'Ada Lovelace', 'Ada Lovelace', 'adalovelace'],
  ])('with %s', async (_label, author, expectedAuthor, expectedContributor) => {
    const { parent, themePath } = await scaffold(template, { author })
    try {
      const style = await fs.readFile(path.join(themePath, 'style.css'), 'utf-8')
      const readme = await fs.readFile(path.join(themePath, 'readme.txt'), 'utf-8')
      const pkg = await fs.readJson(path.join(themePath, 'package.json'))
      const composer = await fs.readFile(path.join(themePath, 'composer.json'), 'utf-8')
      expect(style).toMatch(new RegExp(`^Author: ${expectedAuthor}$`, 'm'))
      expect(style).not.toMatch(/^Author URI:/m)
      expect(readme).toMatch(new RegExp(`^Contributors: ${expectedContributor}$`, 'm'))
      expect(pkg.author).toBe(expectedAuthor)
      for (const text of [style, readme, JSON.stringify(pkg), composer]) {
        for (const token of TEMPLATE_AUTHOR) expect(text).not.toContain(token)
      }
    } finally {
      await fs.remove(parent)
    }
  })
})

describe.each(['basic', 'advanced', 'store'] as const)(
  'scaffolded %s theme review with unusual authors',
  (template) => {
    it.each(['Ada Lovelace', '', '日本語'])(
      'reports 0 errors and 0 warnings for author %j',
      async (author) => {
        const { parent, themePath } = await scaffold(template, { author })
        try {
          const { reviewTheme } = await import('@stratawp/theme-review')
          const report = reviewTheme(themePath)
          // Infos are not problems: the store theme's WooCommerce blocks are reported as
          // third-party blocks THEME-015 does not check.
          const problems = report.findings.filter((f) => f.severity !== 'info')
          expect(problems.map((f) => `${f.ruleId}: ${f.message}`)).toEqual([])
          for (const info of report.findings.filter((f) => f.severity === 'info')) {
            expect(info.message).toMatch(/^woocommerce\/[a-z-]+ is not a core or theme block/)
          }
          if (!author) {
            const style = await fs.readFile(path.join(themePath, 'style.css'), 'utf-8')
            expect(style).toMatch(/^Author: .+$/m)
          }
        } finally {
          await fs.remove(parent)
        }
      }
    )
  }
)

describe('advanced template companion plugin slug', () => {
  it('keeps strata-advanced-content while other strata-advanced tokens become the slug', async () => {
    const { parent, themePath } = await scaffold('advanced', {})
    try {
      const texts: string[] = []
      const walk = async (dir: string): Promise<void> => {
        for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name)
          if (entry.isDirectory()) await walk(full)
          else if (/\.(php|md|txt|css|json|ts|tsx|html)$/.test(entry.name)) {
            texts.push(await fs.readFile(full, 'utf-8'))
          }
        }
      }
      await walk(themePath)
      const all = texts.join('\n')
      expect(all).toContain('strata-advanced-content')
      expect(all).not.toContain('acme-sons-content')
      expect(all).not.toContain('acme_sons_content')
      expect(all).not.toMatch(/strata-advanced(?!-content)/)
      expect(all).toContain("'acme-sons'")
    } finally {
      await fs.remove(parent)
    }
  })
})

/**
 * A theme scaffolded from the published CLI must boot without Composer
 * (P0: every scaffolded theme fatal-errored on activation). The template's
 * composer.json must not point back into the monorepo, and functions.php must
 * load the core that ships in vendor/stratawp/core.
 */
describe.each(['basic', 'advanced', 'store'] as const)(
  'customizeTheme composer.json and autoloading (%s)',
  (template) => {
    let parent: string
    let themePath: string

    const config: ThemeConfig = {
      name: 'Acme Studio Theme',
      slug: 'acme-studio',
      description: 'Composer test theme',
      author: 'Ada Lovelace',
      template,
      cssFramework: 'vanilla',
    }

    beforeAll(async () => {
      parent = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-composer-'))
      themePath = path.join(parent, config.slug)
      await fs.copy(path.join(__dirname, '..', '..', 'templates', `${template}-theme`), themePath, {
        filter: (src) => !src.split(path.sep).some((part) => SKIP_DIRS.has(part)),
      })
      await customizeTheme(themePath, config)
    })

    afterAll(async () => {
      await fs.remove(parent)
    })

    it('names the package after the slug and never points into the monorepo', async () => {
      const raw = await fs.readFile(path.join(themePath, 'composer.json'), 'utf-8')
      expect(raw.match(/"require"\s*:/g)).toHaveLength(1)
      const composer = JSON.parse(raw)
      expect(composer.name).toBe('acme-studio/acme-studio')
      expect(composer.description).toBe('Composer test theme')
      expect(raw).not.toContain('packages/core')
      expect(raw).not.toContain('"path"')
    })

    it('requires the published stratawp/core from Packagist, with no repository entry', async () => {
      const composer = await fs.readJson(path.join(themePath, 'composer.json'))
      expect(composer.require).toEqual({ php: '>=8.1', [CORE_PACKAGE]: CORE_CONSTRAINT })
      expect(CORE_ON_PACKAGIST).toBe(true)
      expect(composer).not.toHaveProperty('repositories')
    })

    it('ships no lock file that pins a monorepo path', async () => {
      expect(await fs.pathExists(path.join(themePath, 'composer.lock'))).toBe(false)
    })

    it('loads core without Composer and registers the PSR-4 namespace composer.json declares', async () => {
      const functionsPhp = await fs.readFile(path.join(themePath, 'functions.php'), 'utf-8')
      expect(functionsPhp).toContain("require_once __DIR__ . '/vendor/stratawp/core/autoload.php';")
      expect(functionsPhp).not.toMatch(/^require_once __DIR__ \. '\/vendor\/autoload\.php';$/m)
      const composer = await fs.readJson(path.join(themePath, 'composer.json'))
      for (const prefix of Object.keys(composer.autoload['psr-4'])) {
        expect(functionsPhp).toContain(
          `stratawp_autoload_psr4( '${prefix.replace(/\\/g, '\\\\')}', __DIR__ . '/inc/' );`
        )
      }
    })

    /**
     * Run the part of the scaffolded functions.php that loads core and the
     * theme's inc/ classes, in a theme folder whose vendor/ is laid out the
     * way each source of core leaves it, and report whether both load.
     */
    async function bootLoader(layout: {
      composer: boolean
      coreAutoloader: boolean
    }): Promise<string> {
      const functionsPhp = await fs.readFile(path.join(themePath, 'functions.php'), 'utf-8')
      const loader = functionsPhp.slice(
        functionsPhp.indexOf("// Composer's autoloader"),
        functionsPhp.indexOf('use StrataWP\\Theme;')
      )
      expect(loader).toContain('vendor/stratawp/core/autoload.php')

      const composer = await fs.readJson(path.join(themePath, 'composer.json'))
      const [prefix] = Object.keys(composer.autoload['psr-4'])
      const dir = await fs.mkdtemp(path.join(parent, 'loader-'))
      const coreDir = path.join(dir, 'vendor', 'stratawp', 'core')
      await fs.copy(path.join(corePackagePath, 'src'), path.join(coreDir, 'src'))
      if (layout.coreAutoloader) {
        await fs.copy(
          path.join(corePackagePath, 'autoload.php'),
          path.join(coreDir, 'autoload.php')
        )
      }
      if (layout.composer) {
        // Stands in for Composer's generated autoloader: PSR-4 for core and the
        // theme's own prefix, as composer.json declares.
        const map = { 'StrataWP\\': coreDir + '/src/', [prefix]: path.join(dir, 'inc') + '/' }
        await fs.outputFile(
          path.join(dir, 'vendor', 'autoload.php'),
          `<?php
spl_autoload_register( static function ( $class ) {
  foreach ( ${phpArray(map)} as $prefix => $base ) {
    if ( 0 === strncmp( $class, $prefix, strlen( $prefix ) ) ) {
      $file = $base . str_replace( '\\\\', '/', substr( $class, strlen( $prefix ) ) ) . '.php';
      if ( is_readable( $file ) ) { require_once $file; }
    }
  }
} );
`
        )
      }
      const ns = prefix.replace(/\\+$/, '')
      await fs.outputFile(
        path.join(dir, 'inc', 'Components', 'LoaderProbe.php'),
        `<?php
namespace ${ns}\\Components;
class LoaderProbe implements \\StrataWP\\ComponentInterface {
  public function get_slug(): string { return 'loader-probe'; }
  public function initialize(): void {}
}
`
      )
      await fs.outputFile(
        path.join(dir, 'boot.php'),
        `<?php\n${loader}\necho class_exists( 'StrataWP\\\\Theme' ) && class_exists( '${ns}\\\\Components\\\\LoaderProbe' ) ? 'ok' : 'missing';\n`
      )
      return execFileSync('php', [path.join(dir, 'boot.php')], { encoding: 'utf-8' })
    }

    it.skipIf(!hasPhp)('boots on the vendored copy without Composer (the fallback)', async () => {
      expect(await bootLoader({ composer: false, coreAutoloader: true })).toBe('ok')
    })

    it.skipIf(!hasPhp)(
      'boots after composer install of core v2.5.0, which has no autoload.php',
      async () => {
        expect(await bootLoader({ composer: true, coreAutoloader: false })).toBe('ok')
      }
    )

    it.skipIf(!hasPhp)(
      'boots after composer install of a core with autoload.php (both loaders)',
      async () => {
        expect(await bootLoader({ composer: true, coreAutoloader: true })).toBe('ok')
      }
    )

    it("pins the vendored core's minor when the theme ships one", async () => {
      const vendored = await fs.mkdtemp(path.join(os.tmpdir(), 'stratawp-vendored-'))
      try {
        const theme = path.join(vendored, config.slug)
        await fs.copy(themePath, theme)
        await fs.outputFile(
          path.join(theme, 'vendor/stratawp/core/src/Theme.php'),
          "<?php\nclass Theme {\n\tpublic const VERSION = '3.4.2';\n}\n"
        )
        await customizeTheme(theme, config)
        const composer = await fs.readJson(path.join(theme, 'composer.json'))
        expect(composer.require[CORE_PACKAGE]).toBe('~3.4.0')
      } finally {
        await fs.remove(vendored)
      }
    })
  }
)

describe('composerPackageName', () => {
  it.each([
    ['acme-studio', 'acme-studio/acme-studio'],
    ['My_Theme', 'my_theme/my_theme'],
    ['--x--', 'x/x'],
    ['日本', 'theme/theme'],
  ])('%j -> %j', (slug, expected) => {
    expect(composerPackageName(slug)).toBe(expected)
  })
})

describe('core autoload.php', () => {
  it.skipIf(!hasPhp)('loads StrataWP classes with no Composer autoloader', () => {
    const script = [
      `require ${JSON.stringify(path.join(corePackagePath, 'autoload.php'))};`,
      "echo class_exists('StrataWP\\\\Theme') && interface_exists('StrataWP\\\\ComponentInterface') && class_exists('StrataWP\\\\Components\\\\Setup') ? 'ok' : 'missing';",
    ].join(' ')
    expect(execFileSync('php', ['-r', script], { encoding: 'utf-8' })).toBe('ok')
  })
})
