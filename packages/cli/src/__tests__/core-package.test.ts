import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CORE_AUTOLOADER_PHP,
  CORE_CONSTRAINT,
  CORE_MIRROR_URL,
  CORE_PACKAGE,
  CORE_VCS_REPOSITORY,
  coreConstraintFor,
  parseCoreVersion,
  requireCore,
  requiresCore,
} from '../utils/core-package.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

describe('requireCore', () => {
  const template = {
    name: 'stratawp/basic-theme',
    require: { php: '>=8.1', 'stratawp/core': '@dev' },
    repositories: [{ type: 'path', url: '../../packages/core' }],
    autoload: { 'psr-4': { 'StrataBasic\\': 'inc/' } },
  }

  it('requires the published core and drops the monorepo path repository', () => {
    const result = requireCore(template, { onPackagist: true })
    expect(result.require).toEqual({ php: '>=8.1', [CORE_PACKAGE]: CORE_CONSTRAINT })
    expect(result).not.toHaveProperty('repositories')
    expect(JSON.stringify(result)).not.toContain('packages/core')
  })

  it('adds the mirror as a vcs repository while Packagist does not serve core', () => {
    const result = requireCore(template, { onPackagist: false })
    expect(result.repositories).toEqual([{ type: 'vcs', url: CORE_MIRROR_URL }])
    expect(result.repositories).toEqual([CORE_VCS_REPOSITORY])
  })

  it('keeps other repositories and never lists the mirror twice', () => {
    const satis = { type: 'composer', url: 'https://satis.example.com' }
    const input = {
      require: { php: '>=8.1' },
      repositories: [satis, { type: 'vcs', url: `${CORE_MIRROR_URL}.git` }],
    }
    expect(requireCore(input, { onPackagist: false }).repositories).toEqual([
      satis,
      CORE_VCS_REPOSITORY,
    ])
    expect(requireCore(input, { onPackagist: true }).repositories).toEqual([satis])
  })

  it('puts core right after php and keeps the order of the other requirements', () => {
    const result = requireCore(
      { require: { php: '>=8.1', 'acme/lib': '^1.0' } },
      { onPackagist: true }
    )
    expect(Object.keys(result.require ?? {})).toEqual(['php', CORE_PACKAGE, 'acme/lib'])
    expect(Object.keys(requireCore({}, { onPackagist: true }).require ?? {})).toEqual([
      CORE_PACKAGE,
    ])
  })

  it('does not change its input', () => {
    const input = structuredClone(template)
    requireCore(input)
    expect(input).toEqual(template)
  })

  it('requires the core line the CLI vendors', () => {
    expect(CORE_CONSTRAINT).toBe('^3.0')
  })

  it('uses the constraint it is given', () => {
    const result = requireCore(template, { onPackagist: true, constraint: '~3.1.0' })
    expect(result.require).toEqual({ php: '>=8.1', [CORE_PACKAGE]: '~3.1.0' })
  })
})

describe('parseCoreVersion', () => {
  it('reads Theme::VERSION', () => {
    expect(parseCoreVersion("class Theme {\n\tpublic const VERSION = '3.0.0';\n}")).toBe('3.0.0')
    expect(parseCoreVersion("const VERSION = '3.1.0-beta.1';")).toBe('3.1.0-beta.1')
  })

  it('returns null when there is no version', () => {
    expect(parseCoreVersion('<?php class Theme {}')).toBeNull()
  })

  it('reads the version of packages/core', () => {
    const themePhp = fs.readFileSync(
      path.join(__dirname, '..', '..', '..', 'core', 'src', 'Theme.php'),
      'utf-8'
    )
    expect(parseCoreVersion(themePhp)).toMatch(/^\d+\.\d+\.\d+/)
  })
})

describe('coreConstraintFor', () => {
  it.each([
    ['3.0.0', '~3.0.0'],
    ['3.2.7', '~3.2.0'],
    ['3.1.0-beta.1', '~3.1.0'],
    ['not a version', null],
  ])('%s -> %s', (version, expected) => {
    expect(coreConstraintFor(version)).toBe(expected)
  })
})

describe('requiresCore', () => {
  it.each([
    [{ require: { 'stratawp/core': '^2.5' } }, true],
    [{ require: { php: '>=8.1' } }, false],
    [{}, false],
    [null, false],
  ])('%j -> %s', (composerJson, expected) => {
    expect(requiresCore(composerJson)).toBe(expected)
  })
})

describe('CORE_AUTOLOADER_PHP', () => {
  it('is byte-identical to packages/core/autoload.php', () => {
    const corePath = path.join(__dirname, '..', '..', '..', 'core', 'autoload.php')
    expect(CORE_AUTOLOADER_PHP).toBe(fs.readFileSync(corePath, 'utf-8'))
  })
})
