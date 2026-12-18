/**
 * Command-line flags for create-stratawp.
 *
 * Every prompt has a flag. Flags pre-answer their prompt; with --yes the
 * remaining prompts take their defaults and the post-create questions
 * (WordPress linking, companion plugin) are skipped, so the scaffolder runs
 * unattended in CI.
 */
import { parseArgs } from 'node:util'
import type { ThemeConfig } from './customize-theme.js'
import { HEADLESS_TEMPLATES } from './utils/headless.js'
import { validateThemeSlug } from './utils/validation.js'
import { gitUserName } from './utils/author.js'

export const TEMPLATES = ['basic', 'advanced', 'store', 'minimal'] as const
export const CSS_FRAMEWORKS = ['vanilla', 'tailwind', 'unocss'] as const
export const SITE_TYPES = ['standard', 'headless'] as const

export const DEFAULTS = {
  name: 'My Awesome Theme',
  description: 'A theme built with StrataWP',
  author: '',
  siteType: 'standard',
  template: 'basic',
  cssFramework: 'unocss',
} as const

export const CREATE_USAGE = `Usage: create-stratawp [slug] [options]

Options:
  -y, --yes                 Accept defaults for anything not given; ask nothing
      --name <name>         Theme name (default: "${DEFAULTS.name}")
      --slug <slug>         Theme slug and directory name (default: from the name)
      --description <text>  Description (default: "${DEFAULTS.description}")
      --author <name>       Author name (default: git config user.name, else "Your Name")
      --site-type <type>    ${SITE_TYPES.join(' | ')} (default: ${DEFAULTS.siteType})
      --template <name>     ${TEMPLATES.join(' | ')} (default: ${DEFAULTS.template})
      --css <framework>     ${CSS_FRAMEWORKS.join(' | ')}, minimal template only (default: ${DEFAULTS.cssFramework})
      --skip-install        Do not run pnpm install
  -h, --help                Show this help
`

export interface CreateOptions {
  /** Answers given on the command line, keyed by prompt name. */
  answers: Partial<ThemeConfig>
  /** Ask no questions: fill the rest with defaults. */
  yes: boolean
  skipInstall: boolean
  help: boolean
}

function oneOf<T extends string>(flag: string, value: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(value)) {
    throw new Error(`--${flag} must be one of: ${allowed.join(', ')} (got "${value}")`)
  }
  return value as T
}

/** Turn a theme name into the default slug, as the interactive prompt does. */
export function slugFromName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '-')
}

/** Parse create-stratawp's argv (without the node and script entries). Throws on bad input. */
export function parseCreateArgs(argv: string[]): CreateOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      yes: { type: 'boolean', short: 'y' },
      name: { type: 'string' },
      slug: { type: 'string' },
      description: { type: 'string' },
      author: { type: 'string' },
      'site-type': { type: 'string' },
      template: { type: 'string' },
      css: { type: 'string' },
      'skip-install': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })

  if (positionals.length > 1) {
    throw new Error(`Expected at most one theme slug, got: ${positionals.join(' ')}`)
  }
  if (values.slug && positionals[0] && values.slug !== positionals[0]) {
    throw new Error(`Slug given twice: "${positionals[0]}" and --slug "${values.slug}"`)
  }

  const answers: Partial<ThemeConfig> = {}
  if (values.name !== undefined) answers.name = values.name
  const slug = values.slug ?? positionals[0]
  if (slug !== undefined) {
    const validation = validateThemeSlug(slug)
    if (!validation.valid) throw new Error(validation.error || `Invalid theme slug "${slug}"`)
    answers.slug = slug
  }
  if (values.description !== undefined) answers.description = values.description
  if (values.author !== undefined) answers.author = values.author
  if (values['site-type'] !== undefined) {
    answers.siteType = oneOf('site-type', values['site-type'], SITE_TYPES)
  }
  if (values.template !== undefined) {
    answers.template = oneOf('template', values.template, TEMPLATES)
  }
  if (values.css !== undefined) answers.cssFramework = oneOf('css', values.css, CSS_FRAMEWORKS)

  if (
    answers.siteType === 'headless' &&
    answers.template &&
    !(HEADLESS_TEMPLATES as readonly string[]).includes(answers.template)
  ) {
    throw new Error(
      `A headless site needs one of these templates: ${HEADLESS_TEMPLATES.join(', ')} (got "${answers.template}")`
    )
  }
  if (answers.cssFramework && answers.template && answers.template !== 'minimal') {
    throw new Error(
      `--css applies only to the minimal template; the ${answers.template} template ships its own styles`
    )
  }

  return {
    answers,
    yes: Boolean(values.yes),
    skipInstall: Boolean(values['skip-install']),
    help: Boolean(values.help),
  }
}

/** Fill every answer the command line left out with its default (the --yes path). */
export function withDefaults(answers: Partial<ThemeConfig>): ThemeConfig {
  const name = answers.name ?? DEFAULTS.name
  const slug = answers.slug ?? slugFromName(name)
  const validation = validateThemeSlug(slug)
  if (!validation.valid) {
    throw new Error(
      `${validation.error || 'Invalid theme slug'} (derived "${slug}" from the name; pass --slug)`
    )
  }
  const template = answers.template ?? DEFAULTS.template
  if (answers.cssFramework && template !== 'minimal') {
    throw new Error(`--css applies only to the minimal template (pass --template minimal)`)
  }
  return {
    name,
    slug,
    description: answers.description ?? DEFAULTS.description,
    author: answers.author ?? DEFAULTS.author,
    siteType: answers.siteType ?? DEFAULTS.siteType,
    template,
    cssFramework: answers.cssFramework ?? DEFAULTS.cssFramework,
  }
}

/**
 * The --yes config: {@link withDefaults}, with the git user's name as the
 * author when --author was not given. When git has no name either, the author
 * stays empty and the theme files get a placeholder, never the template's own
 * author.
 */
export async function withDefaultsAndGitAuthor(
  answers: Partial<ThemeConfig>,
  readGitName: () => Promise<string> = () => gitUserName()
): Promise<ThemeConfig> {
  const author = answers.author ?? (await readGitName())
  return withDefaults({ ...answers, author })
}
