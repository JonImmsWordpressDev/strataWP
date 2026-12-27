import { Command } from 'commander'
import { devCommand } from './commands/dev'
import { buildCommand } from './commands/build'
import { bundleCommand } from './commands/bundle'
import { blockCommand } from './commands/block'
import { componentCommand } from './commands/component'
import { templateCommand } from './commands/template'
import { partCommand } from './commands/part'
import { patternCommand } from './commands/pattern'
import { themeReviewCommand } from './commands/theme-review'
import { screenshotsCommand } from './commands/screenshots'
import { criticalCommand } from './commands/critical'
import { tokensCommand } from './commands/tokens'
import { fontsAddCommand } from './commands/fonts'
import { doctorCommand } from './commands/doctor'
import { startExplorer } from './commands/explorer'
import { designSystemCommand } from './commands/design-system'
import { setupCommand as deploySetupCommand } from './commands/deploy/setup'
import {
  deployCommand,
  listCommand as deployListCommand,
  testCommand as deployTestCommand,
} from './commands/deploy/index'
import type { DeployOptions } from './commands/deploy/index'
import {
  rollbackCommand,
  rollbackListCommand,
  rollbackDiffCommand,
  rollbackMarkStableCommand,
} from './commands/rollback'
import { syncDbPullCommand, syncDbPushCommand } from './commands/sync'
import { bakeClearCommand, bakeCommand, bakePlanCommand } from './commands/bake'
import type { BakeClearOptions, BakeOptions, BakePlanOptions } from './commands/bake'
import { syncTemplatesCommand, listTemplatesCommand } from './commands/deploy/sync-templates'
import { updateCommand } from './commands/update'
import { iconsSetupCommand, iconsUpdateCommand, iconsListCommand } from './commands/icons'
import { getCliVersion } from './version'
import { BETA_REPORT_URL, betaFeatureFor, showBetaNotice } from './utils/beta'

/**
 * Build the stratawp command tree. Commander camelCases option names
 * (--dry-run -> dryRun, --no-backup -> backup: false), so handlers must read
 * those keys; src/__tests__/program-options.test.ts pins the parsed shape.
 */
export function createProgram(): Command {
  const program = new Command()

  program
    .name('stratawp')
    .description('⚡ A modern WordPress theme framework')
    .version(getCliVersion())

  // Development server
  program
    .command('dev')
    .description('Start development server with hot reload')
    .option('-p, --port <port>', 'Port number', '3000')
    .option('-H, --host <host>', 'Host address', 'localhost')
    .action(devCommand)

  // Production build
  program
    .command('build')
    .description('Build theme for production')
    .option('--analyze', 'List the files in dist/ by size after the build')
    .action(buildCommand)

  // Production bundle (deployable theme folder, manifest, optional zip)
  program
    .command('bundle')
    .description('Build and copy only the files WordPress needs into a deployable theme folder')
    .option('-o, --out <dir>', 'Output directory', 'bundle')
    .option('--zip', 'Also write <slug>.zip')
    .option('--no-build', 'Skip the production build')
    .action(bundleCommand)

  // Generate block
  program
    .command('block:new <name>')
    .description(
      'Create a new Gutenberg block (dynamic and server-rendered via render.php by default)'
    )
    .option('--category <category>', 'Block category', 'common')
    .option('--styleFramework <framework>', 'Style framework (none|tailwind|unocss)', 'none')
    .option(
      '--interactive',
      'Add a view.ts script module with an Interactivity API store (viewScriptModule)'
    )
    .option('--js', 'Write plain JavaScript (index.js, edit.jsx) instead of TypeScript')
    .option('--static', 'Static block: save.tsx writes the markup into the post, no render.php')
    .option('--view-script', 'Add a view.ts classic front-end script (viewScript)')
    .option(
      '--php-only',
      'No JavaScript: block.json (supports.autoRegister) and render.php only. Needs WordPress 7.0+'
    )
    .option(
      '--attr <name:type>',
      'With --php-only: add an attribute (string|number|integer|boolean); repeatable',
      (value: string, previous: string[] = []) => [...previous, value]
    )
    .option('--force', 'Replace a block that already exists')
    .action(blockCommand)

  // Generate component
  program
    .command('component:new <name>')
    .description('Create a new theme component')
    .option('-t, --type <type>', 'Component type (service|feature|integration|custom)', 'custom')
    .option('--namespace <namespace>', 'PHP namespace')
    .action(componentCommand)

  // Generate template
  program
    .command('template:new <name>')
    .description('Create a new WordPress template')
    .option(
      '-t, --type <type>',
      'Template type (page|single|archive|404|home|search|custom)',
      'page'
    )
    .option('--description <text>', 'Template description')
    .action(templateCommand)

  // Generate template part
  program
    .command('part:new <name>')
    .description('Create a block template part in parts/ and register it in theme.json')
    .option('-t, --type <type>', 'Part type (header|footer|sidebar|content|custom)', 'custom')
    .action(partCommand)

  // Generate block pattern
  program
    .command('pattern:new <name>')
    .description(
      'Create a block pattern in patterns/ with a header and translatable starter markup'
    )
    .option('--category <slugs>', 'Pattern categories, comma-separated', 'featured')
    .option('--block-types <names>', 'Block Types header, comma-separated (e.g. core/post-content)')
    .option('--inserter <bool>', 'false hides the pattern from the inserter (Inserter: no)')
    .option('--force', 'Replace an existing pattern file')
    .action(patternCommand)

  program
    .command('theme:review [dir]')
    .description('Review a theme against the WordPress.org theme guidelines (approximate)')
    .option('--json', 'Print the report as JSON')
    .option('--strict', 'Fail on warnings as well as errors')
    .option('--type <type>', 'Override the detected theme type: block | classic | hybrid')
    .action(themeReviewCommand)

  program
    .command('doctor')
    .description('Check this theme directory and its tooling for setup problems')
    .option('--json', 'Print the results as JSON')
    .action((options: { json?: boolean }) => doctorCommand(options))

  program
    .command('screenshots')
    .description('Capture viewport screenshots of a running site (home and 404 by default)')
    .option('--routes <list>', 'Comma-separated site paths, e.g. /,/blog')
    .option('--widths <list>', 'Comma-separated viewport widths, e.g. 1280,390')
    .option('--out <dir>', 'Output directory (default .stratawp/screenshots)')
    .option('--base-url <url>', 'Site URL (default WP_BASE_URL, then http://localhost:8888)')
    .action((options) => screenshotsCommand(options))

  program
    .command('critical')
    .description(
      'Extract above-the-fold CSS from rendered pages into dist/critical/critical.css (run after build)'
    )
    .option(
      '--url <url>',
      'Page to extract from; repeat for more pages (default WP_BASE_URL, then http://localhost:8888/)',
      (value: string, previous: string[] = []) => [...previous, value]
    )
    .option('--dist <dir>', 'Theme build directory (default dist)')
    .option('--out <file>', 'Output file (default <dist>/critical/critical.css)')
    .action((options) => criticalCommand(options))

  // Design tokens (W3C DTCG) -> theme.json presets and CSS custom properties
  program
    .command('tokens')
    .description(
      'Generate theme.json presets and CSS custom properties from tokens/*.json (W3C DTCG), with contrast checks'
    )
    .option('--tokens <dir>', 'Token folder (default tokens)')
    .option('--theme-json <file>', 'theme.json to update (default theme.json)')
    .option('--css <file>', 'CSS custom properties file (default dist/tokens.css)')
    .option('--no-css', 'Do not write the CSS file')
    .option('--check', 'Write nothing; exit 1 when theme.json is out of date with the tokens')
    .option('--strict', 'Exit 1 on warnings (contrast, WordPress default slugs) as well')
    .action((options) => tokensCommand(options))

  program
    .command('fonts:add <family>')
    .description(
      'Self-host a Google Fonts family: woff2 files and licence in assets/fonts, fontFace entries in theme.json (or tokens/)'
    )
    .option('--weights <list>', 'Comma-separated weights (default 400,700)')
    .option('--styles <list>', 'normal and/or italic, comma-separated (default normal)')
    .option('--subsets <list>', 'Google subsets, comma-separated (default latin)')
    .option(
      '--fallback <generic>',
      'Generic family after the font (default: from its google/fonts category)'
    )
    .option('--force', 'Replace existing font or licence files that differ')
    .action((family: string, options) => fontsAddCommand(family, options))

  // Design system setup
  program
    .command('design-system:setup <framework>')
    .description('Set up a design system (tailwind|unocss)')
    .action(designSystemCommand)

  // Component explorer
  program
    .command('explorer')
    .description("Browse the theme's blocks, patterns, templates and parts")
    .option('-p, --port <port>', 'Port number', '3000')
    .option('-H, --host <host>', 'Host address', 'localhost')
    .option('--no-open', 'Do not open browser automatically')
    .action((options: any) => startExplorer(options))

  // Deployment commands
  program
    .command('deploy:setup')
    .description(
      "Configure a deployment environment (saved in the theme's .stratawp-deploy.json; outside a theme, in ~/.stratawp/deploy-config.json)"
    )
    .action(deploySetupCommand)

  program
    .command('deploy <environment>')
    .description('Deploy theme to specified environment')
    .option('--no-build', 'Skip build step')
    .option('--dry-run', 'Show what would be deployed without deploying')
    .option('--force', 'Deploy without confirmation prompt')
    .option('--fresh', 'Ignore manifest and upload all files (full deploy)')
    .option('--no-backup', 'Skip creating backup')
    .option('--verbose', 'Show detailed debug output')
    .option(
      '--clear-baked',
      'After a successful deploy, clear the database copies bake queued without asking'
    )
    .option(
      '--use-global-config',
      "Use the environment from ~/.stratawp/deploy-config.json even when its remotePath is not this theme's folder"
    )
    .action((env: string, opts: DeployOptions) => deployCommand(env, opts))

  program
    .command('deploy:list')
    .description('List configured deployment environments')
    .action(deployListCommand)

  program
    .command('deploy:test <environment>')
    .description('Test connection to deployment environment')
    .action(deployTestCommand)

  // Rollback commands
  program
    .command('rollback <environment> [snapshot]')
    .description('Restore the remote theme from a backup taken before an SSH deploy')
    .option(
      '--force',
      'Roll back without the confirmation prompt (protected environments still ask)'
    )
    .option(
      '--use-global-config',
      "Use the environment from ~/.stratawp/deploy-config.json even when its remotePath is not this theme's folder"
    )
    .action((environment, snapshot, options) => rollbackCommand(environment, snapshot, options))

  program
    .command('rollback:list')
    .alias('rollback:ls')
    .description('List available deployment snapshots')
    .option('-e, --environment <env>', 'Filter by environment')
    .option('-n, --limit <number>', 'Limit results', '10')
    .action(rollbackListCommand)

  program
    .command('rollback:diff <snapshot1> <snapshot2>')
    .description('Compare two snapshots')
    .action(rollbackDiffCommand)

  program
    .command('rollback:mark-stable <snapshot>')
    .description('Mark a snapshot as known-good (stable)')
    .action(rollbackMarkStableCommand)

  // Sync commands
  program
    .command('sync:db:pull <environment>')
    .description('Pull database from remote environment to local')
    .option('--tables <tables>', 'Only sync specific tables (comma-separated)')
    .option('--no-url-replace', 'Skip URL replacement')
    .option('--dry-run', 'Show what would be done without doing it')
    .action(syncDbPullCommand)

  program
    .command('sync:db:push <environment>')
    .description('Push local database to remote environment')
    .option('--tables <tables>', 'Only sync specific tables (comma-separated)')
    .option('--no-url-replace', 'Skip URL replacement')
    .option('--dry-run', 'Show what would be done without doing it')
    .option('--force', 'Skip confirmation prompt')
    .action(syncDbPushCommand)

  program
    .command('sync:templates <environment>')
    .description('Sync FSE templates from local database to remote via SSH')
    .option('-t, --template <name>', 'Sync a specific template by slug')
    .option('--all', 'Sync all templates (the default)')
    .option('--dry-run', 'Show what would be synced without syncing')
    .option('--wp-path <path>', 'Local WordPress root path')
    .option('--wp-cli <path>', 'Path to local WP-CLI binary')
    .option('--verbose', 'Show detailed output')
    .option(
      '--use-global-config',
      "Use the environment from ~/.stratawp/deploy-config.json even when its remotePath is not this theme's folder"
    )
    .action(syncTemplatesCommand)

  program
    .command('sync:templates:list <environment>')
    .description('List FSE templates on local and remote')
    .option('--wp-path <path>', 'Local WordPress root path')
    .option('--wp-cli <path>', 'Path to local WP-CLI binary')
    .action(listTemplatesCommand)

  // Bake commands
  program
    .command('bake:plan <environment>')
    .description(
      'Show how Site Editor templates, parts, synced patterns and Global Styles differ from the theme files'
    )
    .option('--only <kinds>', 'Limit to templates, parts, patterns and/or styles (comma-separated)')
    .option('--json', 'Print the plan as JSON')
    .option('--theme <slug>', 'Theme slug on the site (default: the directory name)')
    .action((env: string, opts: BakePlanOptions) => bakePlanCommand(env, opts))

  program
    .command('bake <environment>')
    .description(
      'Bake Site Editor templates, parts, synced patterns and Global Styles into the theme files, copying the fonts they use (never writes to the site)'
    )
    .option('--only <kinds>', 'Limit to templates, parts, patterns and/or styles (comma-separated)')
    .option('--dry-run', 'Show what would be written without writing anything')
    .option('--yes-to-safe', 'Apply every safe item without asking')
    .option('--accept-suggested', 'Accept suggested resolutions without asking')
    .option('--force', 'Write even when target files have uncommitted changes')
    .option('--theme <slug>', 'Theme slug on the site (default: the directory name)')
    .action((env: string, opts: BakeOptions) => bakeCommand(env, opts))

  program
    .command('bake:clear <environment>')
    .description(
      'Clear the Site Editor database copies bake queued: templates, parts and synced patterns go to the trash, Global Styles is reset'
    )
    .option('--yes', 'Clear without asking')
    .option('--dry-run', 'List what would be cleared without clearing anything')
    .option('--verbose', 'Also print the Global Styles record before it is reset')
    .option('--theme <slug>', 'Theme slug on the site (default: the directory name)')
    .option(
      '--use-global-config',
      "Use the environment from ~/.stratawp/deploy-config.json even when its remotePath is not this theme's folder"
    )
    .action((env: string, opts: BakeClearOptions) => bakeClearCommand(env, opts))

  // Update command
  program
    .command('update')
    .description('Check for and apply StrataWP package updates')
    .option('-c, --check', 'Check for updates without applying them')
    .option('-f, --force', 'Skip confirmation prompts')
    .action(updateCommand)

  // Icon font management
  program
    .command('icons:setup')
    .description('Set up icon font directory (Flaticon)')
    .option('--zip <path>', 'Path to Flaticon icon font ZIP file')
    .action(iconsSetupCommand)

  program
    .command('icons:update')
    .description('Update icon font from new ZIP file')
    .option('--zip <path>', 'Path to Flaticon icon font ZIP file')
    .action(iconsUpdateCommand)

  program.command('icons:list').description('List available icon names').action(iconsListCommand)

  // bake, deploy (with rollback) and sync are beta: say so in --help, and once per theme on run.
  for (const command of program.commands) {
    if (betaFeatureFor(command.name())) command.description(`[beta] ${command.description()}`)
  }
  program.addHelpText(
    'after',
    `\nCommands marked [beta] are new and may change. Report problems at ${BETA_REPORT_URL}`
  )
  program.hook('preAction', (_program, actionCommand) => {
    const feature = betaFeatureFor(actionCommand.name())
    if (feature) showBetaNotice(feature)
  })

  return program
}
