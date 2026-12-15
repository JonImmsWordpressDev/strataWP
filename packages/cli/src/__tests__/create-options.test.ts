import { describe, it, expect } from 'vitest'
import { DEFAULTS, parseCreateArgs, withDefaults } from '../create-options.js'

describe('parseCreateArgs', () => {
  it('returns no answers and interactive mode with no flags', () => {
    expect(parseCreateArgs([])).toEqual({
      answers: {},
      yes: false,
      skipInstall: false,
      help: false,
    })
  })

  it('reads every flag', () => {
    const options = parseCreateArgs([
      '--yes',
      '--name',
      'Acme',
      '--slug',
      'acme',
      '--description',
      'Desc',
      '--author',
      'Ada',
      '--site-type',
      'standard',
      '--template',
      'minimal',
      '--css',
      'vanilla',
      '--skip-install',
    ])
    expect(options).toEqual({
      yes: true,
      skipInstall: true,
      help: false,
      answers: {
        name: 'Acme',
        slug: 'acme',
        description: 'Desc',
        author: 'Ada',
        siteType: 'standard',
        template: 'minimal',
        cssFramework: 'vanilla',
      },
    })
  })

  it('takes the slug as a positional argument (npx create-stratawp my-theme)', () => {
    expect(parseCreateArgs(['my-theme', '-y']).answers.slug).toBe('my-theme')
  })

  it.each([
    [['--template', 'fancy'], /--template must be one of/],
    [['--css', 'bootstrap'], /--css must be one of/],
    [['--css', 'panda'], /--css must be one of/],
    [['--template', 'basic', '--css', 'tailwind'], /only to the minimal template/],
    [['--no-typescript'], /Unknown option/],
    [['--no-testing'], /Unknown option/],
    [['--site-type', 'spa'], /--site-type must be one of/],
    [['Bad Slug'], /URL-friendly/],
    [['one', 'two'], /at most one theme slug/],
    [['one', '--slug', 'two'], /Slug given twice/],
    [['--site-type', 'headless', '--template', 'store'], /headless site needs/],
    [['--bogus'], /Unknown option/],
  ])('rejects %j', (argv, message) => {
    expect(() => parseCreateArgs(argv)).toThrow(message)
  })
})

describe('withDefaults', () => {
  it('fills everything with the interactive defaults', () => {
    expect(withDefaults({})).toEqual({ ...DEFAULTS, slug: 'my-awesome-theme' })
  })

  it('derives the slug from a given name', () => {
    expect(withDefaults({ name: 'Studio Theme' }).slug).toBe('studio-theme')
  })

  it('refuses --css unless the template is minimal', () => {
    expect(() => withDefaults({ cssFramework: 'tailwind' })).toThrow(/minimal template/)
    expect(withDefaults({ template: 'minimal', cssFramework: 'tailwind' }).cssFramework).toBe(
      'tailwind'
    )
  })

  it('refuses a name that makes an invalid slug', () => {
    expect(() => withDefaults({ name: '2025 Theme' })).toThrow(/pass --slug/)
  })
})
