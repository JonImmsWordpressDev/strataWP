import fs from 'fs-extra'
import path from 'path'

/** What the scaffolder builds: a classic WordPress theme, or the theme as a CMS plus a decoupled frontend. */
export type SiteType = 'standard' | 'headless'

/** Theme templates that can back a headless site (store needs WooCommerce's own headless stack). */
export const HEADLESS_TEMPLATES = ['basic', 'advanced'] as const

/** Bundled frontend starter, relative to the cli's templates directory. */
export const FRONTEND_TEMPLATE = path.join('frontends', 'nextjs')

/** The frontend is created next to the theme: `<slug>` and `<slug>-frontend`. */
export function frontendDirName(slug: string): string {
  return `${slug}-frontend`
}

const HEADLESS_LINE = 'new \\StrataWP\\Components\\Headless(),'

/**
 * Add the core `Headless` component to a theme's component list, on its own
 * line after `new Setup(),` and with the same indentation. Returns the source
 * unchanged when the component is already there.
 */
export function enableHeadlessComponent(functionsPhp: string): string {
  if (functionsPhp.includes('Components\\Headless(')) return functionsPhp
  const match = functionsPhp.match(/^([ \t]*)new (?:\\StrataWP\\Components\\)?Setup\(\),[ \t]*$/m)
  if (!match || match.index === undefined) {
    throw new Error('functions.php has no `new Setup(),` line to add the Headless component after')
  }
  const end = match.index + match[0].length
  return `${functionsPhp.slice(0, end)}\n${match[1]}${HEADLESS_LINE}${functionsPhp.slice(end)}`
}

/**
 * Turn on the vite plugin's design token export (`dist/tokens.json` and
 * `dist/tokens.css`), which the frontend's `pnpm tokens` copies. Returns the
 * source unchanged when tokens are already configured.
 */
export function enableTokenExport(viteConfig: string): string {
  if (/\btokens\s*:/.test(viteConfig)) return viteConfig
  const match = viteConfig.match(/^([ \t]*)strataWP\(\{[ \t]*$/m)
  if (!match || match.index === undefined) {
    throw new Error('vite.config.ts has no `strataWP({` call to enable tokens in')
  }
  const end = match.index + match[0].length
  return `${viteConfig.slice(0, end)}\n${match[1]}  tokens: true,${viteConfig.slice(end)}`
}

export interface FrontendOptions {
  /** Theme slug; the frontend package is named `<slug>-frontend`. */
  slug: string
  /** Human-readable site name for the README heading and page titles. */
  name: string
  /** Absolute path of the theme directory, for `pnpm tokens`. */
  themePath: string
  /** Absolute path to create the frontend in. Must not exist. */
  frontendPath: string
  /** The cli's templates directory. */
  templatesDir: string
  /** npm ranges for workspace packages (the cli's `templateDependencies`). */
  templateDependencies?: Record<string, string>
}

/**
 * Whether a path relative to the starter is a local install or build folder
 * (`node_modules`, `.next`) that a monorepo checkout may hold and a new site
 * must not get.
 */
export function isLocalBuildOutput(relativePath: string): boolean {
  return relativePath.split(/[\\/]/).some((part) => part === 'node_modules' || part === '.next')
}

/** Copy the Next.js starter and stamp it with the site's names, paths and package versions. */
export async function scaffoldHeadlessFrontend(options: FrontendOptions): Promise<void> {
  const { frontendPath } = options
  const source = path.join(options.templatesDir, FRONTEND_TEMPLATE)
  await fs.copy(source, frontendPath, {
    // Test the path inside the starter, not the absolute one: an installed cli
    // lives under node_modules, so every absolute source path would match.
    filter: (src) => !isLocalBuildOutput(path.relative(source, src)),
  })

  // npm drops .gitignore from published packages, so the template ships it without the dot.
  const gitignore = path.join(frontendPath, 'gitignore')
  if (await fs.pathExists(gitignore))
    await fs.move(gitignore, path.join(frontendPath, '.gitignore'))

  const packageJsonPath = path.join(frontendPath, 'package.json')
  const packageJson = await fs.readJson(packageJsonPath)
  packageJson.name = frontendDirName(options.slug)
  packageJson.description = `Next.js frontend for ${options.name}`
  for (const group of ['dependencies', 'devDependencies']) {
    const deps = packageJson[group]
    if (!deps) continue
    for (const [dep, range] of Object.entries(deps)) {
      if (typeof range === 'string' && range.startsWith('workspace:')) {
        deps[dep] = options.templateDependencies?.[dep] ?? 'latest'
      }
    }
  }
  await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 })

  // The token script defaults to the theme next door; STRATAWP_THEME_DIR still overrides it.
  const tokensScript = path.join(frontendPath, 'scripts', 'sync-tokens.mjs')
  const themeRelative = path.relative(frontendPath, options.themePath).split(path.sep).join('/')
  const script = await fs.readFile(tokensScript, 'utf-8')
  await fs.writeFile(tokensScript, script.split('__THEME_DIR__').join(themeRelative))

  const siteName = options.name.replace(/[\\']/g, (c) => `\\${c}`)
  const layoutPath = path.join(frontendPath, 'app', 'layout.tsx')
  const layout = await fs.readFile(layoutPath, 'utf-8')
  await fs.writeFile(
    layoutPath,
    layout
      .replace("default: 'StrataWP Headless'", () => `default: '${siteName}'`)
      .replace("template: '%s | StrataWP Headless'", () => `template: '%s | ${siteName}'`)
      .replace(
        '<Link href="/">StrataWP Headless</Link>',
        () => `<Link href="/">{'${siteName}'}</Link>`
      )
  )

  const readmePath = path.join(frontendPath, 'README.md')
  const readme = await fs.readFile(readmePath, 'utf-8')
  await fs.writeFile(
    readmePath,
    readme.replace(/^#\s+.*$/m, () => `# ${options.name} frontend`)
  )
}
