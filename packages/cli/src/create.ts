import prompts from 'prompts'
import chalk from 'chalk'
import ora from 'ora'
import { execa } from 'execa'
import fs from 'fs-extra'
import path from 'path'
import os from 'os'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { customizeTheme, type ThemeConfig } from './customize-theme.js'
import { getCliVersion, getTemplateDependencies } from './version.js'
import { setupCompanionPlugin } from './utils/companion-plugin.js'
import { buildMinimalFunctionsPhp } from './minimal-functions.js'
import { validateThemeSlug } from './utils/validation.js'
import { writeThemeGitignore } from './utils/theme-gitignore.js'
import {
  COMPOSER_LOCK_HINT,
  ensureComposerLock,
  needsComposerLock,
  type ComposerLockResult,
} from './utils/composer-lock.js'
import { gitUserName } from './utils/author.js'
import {
  CREATE_USAGE,
  DEFAULTS,
  parseCreateArgs,
  withDefaultsAndGitAuthor,
  type CreateOptions,
} from './create-options.js'
import {
  buildMinimalThemeJson,
  buildMinimalMainCss,
  buildMinimalReadmeTxt,
  buildMinimalStyleCss,
  buildMinimalHeaderPart,
  buildMinimalFooterPart,
  buildMinimalIndexTemplate,
  buildMinimalSingleTemplate,
  buildMinimalPageTemplate,
  buildPnpmWorkspaceYaml,
  buildMinimalViteConfig,
} from './minimal-files.js'
import { buildMinimalPackageJson } from './minimal-package-json.js'
import { betaNoticeLine } from './utils/beta.js'
import {
  designSystemConfigFiles,
  designSystemEntry,
  type DesignSystemFramework,
} from './design-system-files.js'
import {
  HEADLESS_TEMPLATES,
  enableHeadlessComponent,
  enableTokenExport,
  frontendDirName,
  scaffoldHeadlessFrontend,
} from './utils/headless.js'

export { buildMinimalFunctionsPhp }

/** Bundled template directory for each template choice (`minimal` is built from scratch). */
const TEMPLATE_DIRS = {
  basic: 'basic-theme',
  advanced: 'advanced-theme',
  store: 'store-theme',
} as const

/** Starting templates offered by the scaffolder. */
const TEMPLATE_CHOICES = [
  {
    title: 'Basic Theme (Recommended)',
    description: 'Simple starter with essential blocks and clean structure',
    value: 'basic',
  },
  {
    title: 'Advanced Theme',
    description: 'Portfolio features, team members, advanced blocks',
    value: 'advanced',
  },
  {
    title: 'Store Theme',
    description: 'WooCommerce ready with product features',
    value: 'store',
  },
  {
    title: 'Minimal',
    description: 'Start from scratch with minimal setup',
    value: 'minimal',
  },
]

async function main() {
  let options: CreateOptions
  try {
    options = parseCreateArgs(process.argv.slice(2))
  } catch (error) {
    console.error(chalk.red(`\n✖ ${(error as Error).message}\n`))
    console.error(CREATE_USAGE)
    process.exit(1)
  }
  if (options.help) {
    console.log(CREATE_USAGE)
    return
  }

  console.log(chalk.bold.cyan('\n⚡ Create StrataWP Theme\n'))

  if (options.yes) {
    let config: ThemeConfig
    try {
      config = await withDefaultsAndGitAuthor(options.answers)
    } catch (error) {
      console.error(chalk.red(`\n✖ ${(error as Error).message}\n`))
      process.exit(1)
    }
    await createTheme(config, options)
    return
  }

  // Flags given on the command line answer their prompt; the rest are asked.
  prompts.override(options.answers)
  const response = await prompts([
    {
      type: 'text',
      name: 'name',
      message: 'Theme name:',
      initial: 'My Awesome Theme',
    },
    {
      type: 'text',
      name: 'slug',
      message: 'Theme slug (directory name):',
      initial: (prev: string) => prev.toLowerCase().replace(/\s+/g, '-'),
      validate: (value: string) => {
        const validation = validateThemeSlug(value)
        return validation.valid || validation.error || 'Invalid theme slug'
      },
    },
    {
      type: 'text',
      name: 'description',
      message: 'Description:',
      initial: 'A theme built with StrataWP',
    },
    {
      type: 'text',
      name: 'author',
      message: 'Author name:',
      initial: await gitUserName(),
    },
    {
      type: 'select',
      name: 'siteType',
      message: 'Is this a standard WordPress site or headless?',
      choices: [
        {
          title: 'Standard WordPress site',
          description: 'WordPress renders the site with this theme',
          value: 'standard',
        },
        {
          title: 'Headless WordPress (beta)',
          description: 'WordPress is the CMS; a Next.js frontend renders the site',
          value: 'headless',
        },
      ],
      initial: 0,
    },
    {
      type: 'select',
      name: 'template',
      message: (_prev: string, values: { siteType?: string }) =>
        values.siteType === 'headless'
          ? 'Choose the theme template for the CMS side:'
          : 'Choose a starting template:',
      choices: (_prev: string, values: { siteType?: string }) =>
        TEMPLATE_CHOICES.filter(
          (choice) =>
            values.siteType !== 'headless' ||
            (HEADLESS_TEMPLATES as readonly string[]).includes(choice.value)
        ),
      initial: 0,
    },
    {
      type: (_prev: string, values: { template?: string }) =>
        values.template === 'minimal' ? 'select' : null,
      name: 'cssFramework',
      message: 'CSS Framework:',
      choices: [
        { title: 'Vanilla CSS (Custom Properties)', value: 'vanilla' },
        { title: 'Tailwind CSS', value: 'tailwind' },
        { title: 'UnoCSS (Recommended)', value: 'unocss' },
      ],
      initial: 2,
    },
  ])

  if (!response.slug) {
    console.log(chalk.red('\n✖ Theme creation cancelled\n'))
    process.exit(1)
  }

  const config: ThemeConfig = {
    ...response,
    cssFramework: response.cssFramework ?? DEFAULTS.cssFramework,
  }

  await createTheme(config, options)
}

async function createTheme(
  config: ThemeConfig,
  options: Pick<CreateOptions, 'yes' | 'skipInstall'>
) {
  const spinner = ora('Creating theme...').start()

  try {
    const themePath = path.resolve(process.cwd(), config.slug)

    // Check if directory exists
    if (await fs.pathExists(themePath)) {
      spinner.fail(`Directory ${config.slug} already exists`)
      process.exit(1)
    }

    const headless = config.siteType === 'headless'
    const frontendPath = path.resolve(process.cwd(), frontendDirName(config.slug))
    if (headless && (await fs.pathExists(frontendPath))) {
      spinner.fail(`Directory ${frontendDirName(config.slug)} already exists`)
      process.exit(1)
    }

    if (config.template === 'minimal') {
      // Create minimal structure from scratch
      await fs.ensureDir(themePath)
      spinner.text = 'Creating basic structure...'
      await createBasicStructure(themePath, config)
    } else {
      // Copy example theme from bundled templates
      spinner.text = `Setting up ${config.template} theme template...`

      // Get the templates directory path
      const __filename = fileURLToPath(import.meta.url)
      const __dirname = dirname(__filename)
      const templatesDir = path.join(__dirname, '..', 'templates')

      const templatePath = path.join(templatesDir, TEMPLATE_DIRS[config.template])

      // Copy template to destination
      await fs.copy(templatePath, themePath)

      spinner.text = 'Customizing theme...'
      await customizeTheme(themePath, config)

      if (headless) {
        spinner.text = 'Setting up the headless frontend...'
        await setupHeadless(themePath, frontendPath, config, templatesDir)
      }
    }

    await writeThemeGitignore(themePath)

    if (!options.skipInstall) {
      spinner.text = 'Installing dependencies...'
      await execa('pnpm', ['install'], { cwd: themePath })
      if (headless) {
        await execa('pnpm', ['install'], { cwd: frontendPath })
      }
    }

    // `composer update stratawp/core` needs composer.lock, which the scaffold does not ship.
    let composerLock: ComposerLockResult = 'not-needed'
    if (!options.skipInstall) {
      spinner.text = 'Running composer install...'
      composerLock = await ensureComposerLock(themePath, async (command, args, cwd) => {
        const { exitCode } = await execa(command, args, { cwd, reject: false })
        return exitCode === 0
      })
    } else if (await needsComposerLock(themePath)) {
      composerLock = 'no-composer'
    }

    spinner.succeed(chalk.green('Theme created successfully!'))
    if (composerLock === 'failed') {
      console.log(
        chalk.yellow(
          '\n⚠️  composer install failed, so the theme runs on its vendored copy of StrataWP core.'
        )
      )
    }

    // Offer to link to WordPress; the advanced theme's content types live in a companion plugin
    const companion = await setupCompanionPlugin({
      templateName: TEMPLATE_DIRS[config.template as keyof typeof TEMPLATE_DIRS] ?? config.template,
      // --yes asks nothing: no WordPress link, so no companion plugin install.
      link: () =>
        options.yes ? Promise.resolve(undefined) : offerWordPressLinking(themePath, config.slug),
      confirm: async () => {
        const { install } = await prompts({
          type: 'confirm',
          name: 'install',
          message:
            'Install the companion plugin (portfolio, team, testimonial and case-study content types) into this WordPress site?',
          initial: true,
        })
        return Boolean(install)
      },
    })
    if (config.template === 'advanced') {
      console.log(
        companion.installed
          ? chalk.green(`\n✓ ${companion.message}`)
          : chalk.dim(`\n${companion.message}`)
      )
    }

    console.log(chalk.cyan('\n📦 Next steps:\n'))
    console.log(`  cd ${config.slug}`)
    if (options.skipInstall) console.log('  pnpm install')
    if (composerLock === 'no-composer' || composerLock === 'failed') {
      console.log(`  ${COMPOSER_LOCK_HINT}`)
    }
    console.log('  pnpm dev')
    if (headless) {
      console.log(chalk.cyan('\n🌐 Headless frontend:\n'))
      console.log(chalk.yellow(`  ${betaNoticeLine('headless')}\n`))
      console.log(`  cd ${frontendDirName(config.slug)}`)
      console.log('  cp .env.example .env.local   # then set WORDPRESS_URL and the shared secret')
      console.log('  pnpm dev -p 3001')
      console.log(
        chalk.dim(
          '\n  In wp-config.php, define STRATAWP_HEADLESS_FRONTEND_URL and STRATAWP_HEADLESS_SECRET\n  so Preview and publish webhooks reach the frontend (see its README).'
        )
      )
    }
    console.log()
  } catch (error) {
    spinner.fail('Failed to create theme')
    console.error(error)
    process.exit(1)
  }
}

/** Enable the Headless component and token export in the theme, then create the Next.js frontend next to it. */
async function setupHeadless(
  themePath: string,
  frontendPath: string,
  config: ThemeConfig,
  templatesDir: string
) {
  const functionsPath = path.join(themePath, 'functions.php')
  await fs.writeFile(
    functionsPath,
    enableHeadlessComponent(await fs.readFile(functionsPath, 'utf-8'))
  )
  const viteConfigPath = path.join(themePath, 'vite.config.ts')
  await fs.writeFile(viteConfigPath, enableTokenExport(await fs.readFile(viteConfigPath, 'utf-8')))

  const cliPackageJson = await fs.readJson(path.join(templatesDir, '..', 'package.json'))
  await scaffoldHeadlessFrontend({
    slug: config.slug,
    name: config.name,
    themePath,
    frontendPath,
    templatesDir,
    templateDependencies: cliPackageJson.templateDependencies,
  })
}

/** Returns the linked site's root path, or undefined when no link was created. */
async function offerWordPressLinking(themePath: string, slug: string): Promise<string | undefined> {
  console.log()
  const { shouldLink } = await prompts({
    type: 'confirm',
    name: 'shouldLink',
    message: 'Would you like to link this theme to a WordPress installation?',
    initial: true,
  })

  if (!shouldLink) {
    return undefined
  }

  const wordpressSites = await detectWordPressSites()

  if (wordpressSites.length === 0) {
    console.log(chalk.yellow('\n⚠️  No WordPress installations detected automatically.'))
    console.log(chalk.dim('You can manually create a symlink later:\n'))
    console.log(chalk.dim(`  ln -s "${themePath}" /path/to/wordpress/wp-content/themes/${slug}\n`))
    return undefined
  }

  const { selectedSite } = await prompts({
    type: 'select',
    name: 'selectedSite',
    message: 'Select WordPress installation:',
    choices: wordpressSites.map((site) => ({
      title: `${site.name} (${site.type})`,
      description: site.path,
      value: site,
    })),
  })

  if (!selectedSite) {
    return undefined
  }

  try {
    const targetPath = path.join(selectedSite.path, 'wp-content', 'themes', slug)

    // Check if target already exists
    if (await fs.pathExists(targetPath)) {
      console.log(chalk.yellow(`\n⚠️  Theme already exists at ${targetPath}`))
      return undefined
    }

    // Create symlink
    await fs.ensureSymlink(themePath, targetPath)
    console.log(chalk.green(`\n✓ Linked theme to ${selectedSite.name}`))
    console.log(chalk.dim(`  ${targetPath}`))
    return selectedSite.path
  } catch (error) {
    console.log(chalk.red('\n✖ Failed to create symlink'))
    console.log(chalk.dim('You can manually create it:\n'))
    console.log(
      chalk.dim(
        `  ln -s "${themePath}" ${path.join(selectedSite.path, 'wp-content', 'themes', slug)}\n`
      )
    )
  }

  return undefined
}

interface WordPressSite {
  name: string
  path: string
  type: 'Local by Flywheel' | 'MAMP' | 'Custom'
}

async function detectWordPressSites(): Promise<WordPressSite[]> {
  const sites: WordPressSite[] = []
  const homeDir = os.homedir()

  // Detect Local by Flywheel sites
  const localSitesPath = path.join(homeDir, 'Local Sites')
  if (await fs.pathExists(localSitesPath)) {
    try {
      const localDirs = await fs.readdir(localSitesPath)
      for (const dir of localDirs) {
        const sitePath = path.join(localSitesPath, dir, 'app', 'public')
        const wpConfigPath = path.join(sitePath, 'wp-config.php')
        if (await fs.pathExists(wpConfigPath)) {
          sites.push({
            name: dir,
            path: sitePath,
            type: 'Local by Flywheel',
          })
        }
      }
    } catch (error) {
      // Ignore errors
    }
  }

  // Detect MAMP sites (macOS)
  if (process.platform === 'darwin') {
    const mampPath = '/Applications/MAMP/htdocs'
    if (await fs.pathExists(mampPath)) {
      try {
        const mampDirs = await fs.readdir(mampPath)
        for (const dir of mampDirs) {
          const sitePath = path.join(mampPath, dir)
          const wpConfigPath = path.join(sitePath, 'wp-config.php')
          if (await fs.pathExists(wpConfigPath)) {
            sites.push({
              name: dir,
              path: sitePath,
              type: 'MAMP',
            })
          }
        }
      } catch (error) {
        // Ignore errors
      }
    }
  }

  // Could add more detection methods here:
  // - XAMPP
  // - Docker containers
  // - Custom paths from config file

  return sites
}

async function createBasicStructure(themePath: string, config: ThemeConfig) {
  // Create package.json
  const packageJson = buildMinimalPackageJson(config, {
    cliVersion: getCliVersion(),
    templateDependencies: getTemplateDependencies(),
  })

  await fs.writeJson(path.join(themePath, 'package.json'), packageJson, { spaces: 2 })
  await fs.writeFile(path.join(themePath, 'pnpm-workspace.yaml'), buildPnpmWorkspaceYaml())

  // Create style.css and the WordPress.org readme.txt
  await fs.writeFile(path.join(themePath, 'style.css'), buildMinimalStyleCss(config))
  await fs.writeFile(path.join(themePath, 'readme.txt'), buildMinimalReadmeTxt(config))

  // Create README
  const readme = `# ${config.name}

${config.description}

## Development

\`\`\`bash
pnpm dev
\`\`\`

## Build

\`\`\`bash
pnpm build
\`\`\`

Built with [StrataWP](https://github.com/JonImmsWordpressDev/StrataWP)
`

  await fs.writeFile(path.join(themePath, 'README.md'), readme)

  const designSystem: DesignSystemFramework | null =
    config.cssFramework === 'tailwind' || config.cssFramework === 'unocss'
      ? config.cssFramework
      : null

  // Create vite.config.ts
  const viteConfig = buildMinimalViteConfig(config.slug, config.cssFramework)

  await fs.writeFile(path.join(themePath, 'vite.config.ts'), viteConfig)

  // The framework's config files, as `stratawp design-system:setup` writes them
  if (designSystem) {
    const files = {
      ...designSystemConfigFiles(designSystem),
      ...designSystemEntry(designSystem).files,
    }
    for (const [file, content] of Object.entries(files)) {
      await fs.outputFile(path.join(themePath, file), content)
    }
  }

  // Create functions.php
  const functionsPhp = buildMinimalFunctionsPhp(config.slug)

  await fs.writeFile(path.join(themePath, 'functions.php'), functionsPhp)

  // Create theme.json
  const themeJson = buildMinimalThemeJson()

  await fs.writeJson(path.join(themePath, 'theme.json'), themeJson, { spaces: 2 })

  // Create basic directories
  await fs.ensureDir(path.join(themePath, 'src'))
  await fs.ensureDir(path.join(themePath, 'src/css'))
  await fs.ensureDir(path.join(themePath, 'src/js'))
  await fs.ensureDir(path.join(themePath, 'src/blocks'))
  await fs.ensureDir(path.join(themePath, 'inc'))
  await fs.ensureDir(path.join(themePath, 'templates'))
  await fs.ensureDir(path.join(themePath, 'parts'))

  // Create main.ts
  await fs.writeFile(
    path.join(themePath, 'src/js/main.ts'),
    `${designSystem ? `${designSystemEntry(designSystem).importLine}\n` : ''}import '../css/main.css'\n\nconsole.log('${config.name} loaded')\n`
  )

  // Create editor.ts
  await fs.writeFile(path.join(themePath, 'src/js/editor.ts'), `import '../css/editor.css'\n`)

  // Create main.css
  await fs.writeFile(path.join(themePath, 'src/css/main.css'), buildMinimalMainCss(config.name))

  // Create editor.css
  await fs.writeFile(path.join(themePath, 'src/css/editor.css'), `/* Editor stylesheet */\n`)

  // Create vite-assets.php helper. PHP names cannot hold hyphens or start with a digit.
  const functionPrefix = config.slug.replace(/[^a-z0-9]+/gi, '_').replace(/^(?=\d)/, 'theme_')
  const viteAssetsPhp = `<?php
/**
 * Vite asset loading helper
 */

function ${functionPrefix}_load_vite_assets() {
    $manifest_path = get_template_directory() . '/dist/.vite/manifest.json';

    if (!file_exists($manifest_path)) {
        return;
    }

    $manifest = json_decode(file_get_contents($manifest_path), true);

    if (isset($manifest['src/js/main.ts'])) {
        wp_enqueue_script(
            '${config.slug}-main',
            get_template_directory_uri() . '/dist/' . $manifest['src/js/main.ts']['file'],
            [],
            null,
            true
        );

        if (isset($manifest['src/js/main.ts']['css'])) {
            foreach ($manifest['src/js/main.ts']['css'] as $css) {
                wp_enqueue_style(
                    '${config.slug}-main-css',
                    get_template_directory_uri() . '/dist/' . $css,
                    [],
                    null
                );
            }
        }
    }
}

add_action('wp_enqueue_scripts', '${functionPrefix}_load_vite_assets');
`

  await fs.writeFile(path.join(themePath, 'inc/vite-assets.php'), viteAssetsPhp)

  // Create essential template files
  const indexTemplate = buildMinimalIndexTemplate()

  await fs.writeFile(path.join(themePath, 'templates/index.html'), indexTemplate)

  // Create header template part
  const headerTemplate = buildMinimalHeaderPart()

  await fs.writeFile(path.join(themePath, 'parts/header.html'), headerTemplate)

  // Create footer template part
  const footerTemplate = buildMinimalFooterPart()

  await fs.writeFile(path.join(themePath, 'parts/footer.html'), footerTemplate)

  // Create single post template
  const singleTemplate = buildMinimalSingleTemplate()

  await fs.writeFile(path.join(themePath, 'templates/single.html'), singleTemplate)

  // Create page template
  const pageTemplate = buildMinimalPageTemplate()

  await fs.writeFile(path.join(themePath, 'templates/page.html'), pageTemplate)
}

main().catch((error) => {
  console.error(chalk.red('Error:'), error)
  process.exit(1)
})
