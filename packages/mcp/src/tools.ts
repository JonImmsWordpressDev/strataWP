/**
 * MCP tool registrations for @stratawp/mcp.
 *
 * Each `scaffold_*` tool is backed by a pure CLI generator core
 * (`@stratawp/cli/generators`). The core produces in-memory files; this layer
 * is the only place that touches the filesystem: it writes each file under the
 * caller-provided absolute `targetDir`, which must sit inside the workspace root
 * (`STRATAWP_MCP_ROOT`, or the server's working directory). Existing files are
 * never overwritten unless the caller passes `force: true`.
 *
 * The review tools (`review_theme`, `detect_theme_type`) are read-only wrappers over
 * `@stratawp/theme-review`.
 *
 * The `bake_plan` tool reads a local site's Site Editor items through WP-CLI and reports drift against the theme files; it refuses non-local environments so an agent never opens an SSH session. It only runs a `wpCli` command of exactly `wp`, or one listed in `STRATAWP_MCP_ALLOWED_WP_CLI`, so a repository's config cannot pick the binary an agent executes. Its `themeDir` must sit inside the workspace root, and the config's `wpPath` (which WP-CLI loads `wp-config.php` and the theme from) inside the workspace root or a directory listed in `STRATAWP_MCP_ALLOWED_WP_PATHS`, both after resolving symlinks.
 *
 * The `capture_screenshots` tool drives headless Chromium over the given site and returns images in memory; it writes no files.
 *
 * Tools never call process.exit and never write to stdout (the JSON-RPC
 * channel) — diagnostics, if any, go to stderr.
 */
import { access, lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import {
  generateBlock,
  generateComponent,
  generatePart,
  generatePattern,
  generateTemplate,
  type GenerateResult,
} from '@stratawp/cli/generators'
import {
  assertThemeDir,
  BakeError,
  buildPlan,
  fileCommittedAt,
  isGitRepo,
  formatPlanText,
  loadBakeEnvironment,
  readManifest,
  readSite,
  type OnlyKind,
} from '@stratawp/cli/bake'
import {
  detectTheme,
  exitCodeFor,
  formatReport,
  reviewTheme,
  THEME_TYPES,
} from '@stratawp/theme-review'
import {
  capturePages,
  resolveCaptureOptions,
  ScreenshotOptionsError,
  type CaptureOptions,
  type CaptureResult,
} from '@stratawp/testing/screenshots'
import { z } from 'zod'

/**
 * Shared output shape for every scaffold tool. `written` lists the
 * theme-relative paths that were created; `messages` are the generator's
 * human-readable notes.
 */
const outputSchema = {
  written: z.array(z.string()),
  messages: z.array(z.string()),
} as const

/** Thrown for a scaffold call the tool refuses; reported as an error result. */
class ScaffoldRefused extends Error {}

/**
 * Resolves a path through symlinks, even when its tail does not exist yet:
 * the deepest existing ancestor is resolved and the rest is appended.
 */
async function realpathLoose(path: string): Promise<string> {
  const missing: string[] = []
  let current = resolve(path)
  for (;;) {
    try {
      return join(await realpath(current), ...missing.reverse())
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      const parent = dirname(current)
      if (parent === current) return resolve(path)
      missing.push(basename(current))
      current = parent
    }
  }
}

function isInside(root: string, path: string): boolean {
  const rel = relative(root, path)
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
}

/** The directory scaffold tools may write under: `STRATAWP_MCP_ROOT`, else the working directory. */
export function workspaceRoot(): string {
  const configured = process.env['STRATAWP_MCP_ROOT']?.trim()
  return resolve(configured ? configured : process.cwd())
}

async function assertInsideWorkspace(targetDir: string): Promise<string> {
  const root = await realpathLoose(workspaceRoot())
  const target = await realpathLoose(targetDir)
  if (!isInside(root, target)) {
    throw new ScaffoldRefused(
      `targetDir "${targetDir}" is outside the workspace root "${root}". Start the MCP server in the project directory, or set STRATAWP_MCP_ROOT to a directory that contains the theme.`
    )
  }
  return target
}

/**
 * Refuses `path` (inside the resolved `base` directory) when it, or any directory between `base`
 * and it, is a symlink that resolves outside the workspace root or does not resolve at all. Run
 * before any read or write, so a symlink committed inside a theme can't redirect a scaffold write
 * (or the theme.json read) out of the workspace.
 */
async function assertNoSymlinkEscape(base: string, path: string): Promise<void> {
  const root = await realpathLoose(workspaceRoot())
  const parts = relative(base, path).split(sep).filter(Boolean)
  let current = base
  for (const part of parts) {
    current = join(current, part)
    let stats
    try {
      stats = await lstat(current)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw error
    }
    if (!stats.isSymbolicLink()) continue
    const target = await realpath(current).catch(() => undefined)
    if (target === undefined || !isInside(root, target)) {
      throw new ScaffoldRefused(
        `Refusing to follow the symlink "${relative(base, current)}": it ${target === undefined ? 'does not resolve' : `points outside the workspace root "${root}", to "${target}"`}. Nothing was written.`
      )
    }
  }
}

/**
 * Directories a `bake_plan` environment's `wpPath` may point into besides the workspace root:
 * each comma-separated path in `STRATAWP_MCP_ALLOWED_WP_PATHS`.
 */
export function allowedWpPaths(): string[] {
  return (process.env['STRATAWP_MCP_ALLOWED_WP_PATHS'] ?? '')
    .split(',')
    .map((path) => path.trim())
    .filter((path) => path !== '' && isAbsolute(path))
}

/** Resolves `themeDir` through symlinks and refuses it unless it sits inside the workspace root. */
async function confineThemeDir(themeDir: string): Promise<void> {
  const root = await realpathLoose(workspaceRoot())
  const real = await realpath(themeDir).catch(() => undefined)
  if (real === undefined) {
    throw new BakeError(`themeDir "${themeDir}" does not exist.`)
  }
  if (!isInside(root, real)) {
    throw new BakeError(
      `themeDir "${themeDir}" is outside the workspace root "${root}". Start the MCP server in the project directory, or set STRATAWP_MCP_ROOT to a directory that contains the theme.`
    )
  }
}

/**
 * Resolves a local environment's `wpPath` the way WP-CLI would (relative to the server's working
 * directory), through symlinks, and refuses it unless it sits inside the workspace root or a
 * `STRATAWP_MCP_ALLOWED_WP_PATHS` directory. WP-CLI loads `wp-config.php`, plugins and the theme
 * from it, so a repository's config must not choose it freely.
 */
async function confineWpPath(wpPath: string, environment: string): Promise<string> {
  const real = await realpath(resolve(process.cwd(), wpPath)).catch(() => undefined)
  if (real === undefined) {
    throw new BakeError(`wpPath "${wpPath}" of environment "${environment}" does not exist.`)
  }
  const allowed = [workspaceRoot(), ...allowedWpPaths()]
  for (const dir of allowed) {
    if (isInside(await realpathLoose(dir), real)) return real
  }
  throw new BakeError(
    `bake_plan will not run WP-CLI with wpPath "${wpPath}" from environment "${environment}": it resolves to "${real}", outside the workspace root. To allow it, add the WordPress directory to the STRATAWP_MCP_ALLOWED_WP_PATHS environment variable of the MCP server (comma-separated absolute paths, for example STRATAWP_MCP_ALLOWED_WP_PATHS="${real}").`
  )
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false
  )
}

/**
 * Writes each generated file under `targetDir` (mkdir -p, then writeFile) and
 * returns the standard tool result: machine-readable `structuredContent` plus a
 * text summary for clients that don't read structured output.
 *
 * Nothing is written when `targetDir` is outside the workspace root, or when a
 * generated file already exists and `force` is not set. `edits` lists paths the
 * generator rewrote from their current contents (theme.json for a part), which
 * are expected to exist.
 */
async function writeAndReport(
  targetDir: string,
  generated: GenerateResult,
  options: { force?: boolean; edits?: string[] } = {}
) {
  try {
    const root = await assertInsideWorkspace(targetDir)
    const planned = generated.files.map((file) => {
      const absolutePath = resolve(root, file.path)
      if (!isInside(root, absolutePath)) {
        throw new ScaffoldRefused(`Generated path "${file.path}" escapes targetDir`)
      }
      return { ...file, absolutePath }
    })
    for (const file of planned) await assertNoSymlinkEscape(root, file.absolutePath)

    if (!options.force) {
      const edits = new Set(options.edits ?? [])
      const clashes: string[] = []
      for (const file of planned) {
        if (!edits.has(file.path) && (await exists(file.absolutePath))) clashes.push(file.path)
      }
      if (clashes.length > 0) {
        throw new ScaffoldRefused(
          [
            `Refusing to overwrite ${clashes.length} existing file(s) in ${targetDir}; nothing was written. Pass force: true to overwrite:`,
            ...clashes.map((p) => `  ${p}`),
          ].join('\n')
        )
      }
    }

    const written: string[] = []
    for (const file of planned) {
      await mkdir(dirname(file.absolutePath), { recursive: true })
      // Again after mkdir, right before the write, in case a link appeared since the plan.
      await assertNoSymlinkEscape(root, file.absolutePath)
      await writeFile(file.absolutePath, file.content, 'utf8')
      written.push(file.path)
    }

    const summary = [
      `Wrote ${written.length} file(s) to ${targetDir}:`,
      ...written.map((p) => `  ${p}`),
      ...generated.messages,
    ].join('\n')

    return {
      structuredContent: { written, messages: generated.messages },
      content: [{ type: 'text' as const, text: summary }],
    }
  } catch (error) {
    if (!(error instanceof ScaffoldRefused)) throw error
    return { isError: true, content: [{ type: 'text' as const, text: error.message }] }
  }
}

/**
 * The theme.json in `targetDir`, for generators that register what they create.
 * `themeJson` is undefined when the theme has none; `refused` is the tool
 * result when the folder is out of bounds.
 */
async function readThemeJson(
  targetDir: string
): Promise<{ themeJson?: string } | { refused: CallToolResult }> {
  try {
    const root = await assertInsideWorkspace(targetDir)
    const themeJsonPath = join(root, 'theme.json')
    await assertNoSymlinkEscape(root, themeJsonPath)
    const themeJson = await readFile(themeJsonPath, 'utf8').catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined
        throw error
      }
    )
    return { themeJson }
  } catch (error) {
    if (!(error instanceof ScaffoldRefused)) throw error
    return { refused: { isError: true, content: [{ type: 'text', text: error.message }] } }
  }
}

const targetDir = z
  .string()
  .describe(
    'Absolute path to the theme directory to write files into. It must be inside the workspace root: STRATAWP_MCP_ROOT, or the MCP server working directory'
  )
const force = z
  .boolean()
  .optional()
  .describe('Overwrite files that already exist; without it the call writes nothing if any exist')

/**
 * The WP-CLI commands bake_plan may run: `wp` (found on PATH) plus each
 * comma-separated command in `STRATAWP_MCP_ALLOWED_WP_CLI`, whitespace-normalized.
 */
export function allowedWpCliCommands(): string[] {
  const extra = (process.env['STRATAWP_MCP_ALLOWED_WP_CLI'] ?? '')
    .split(',')
    .map((command) => command.trim().split(/\s+/).filter(Boolean).join(' '))
    .filter(Boolean)
  return ['wp', ...extra]
}

export const MAX_SCREENSHOTS_PER_CALL = 6
export const MAX_WIDTHS_PER_CALL = 2

/** Test seam: lets tests replace the browser-backed capture. */
export interface ToolDeps {
  capturePages?: (options: CaptureOptions) => Promise<CaptureResult>
  readSite?: typeof readSite
}

/**
 * Registers the scaffold, review and screenshot tools on the given server.
 */
export function registerTools(server: McpServer, deps: ToolDeps = {}): void {
  server.registerTool(
    'scaffold_block',
    {
      title: 'Scaffold a Gutenberg block',
      description:
        'Generates a Gutenberg block under src/blocks/<slug> in the target theme, like `stratawp block:new`. By default it is a dynamic TypeScript block (block.json, index.tsx, edit.tsx, render.php, style.css) rendered on the server by render.php. `js` writes plain JavaScript (index.js, edit.jsx). `static` makes a static block: save.tsx writes the markup into the post and there is no render.php. `interactive` adds a view.ts script module with an Interactivity API store (viewScriptModule). `viewScript` adds a view.ts classic front-end script (viewScript). `phpOnly` writes no JavaScript, only block.json (supports.autoRegister), render.php and style.css, with `attributes` as its block.json attributes; WordPress 7.0+ registers it in the editor. `interactive` cannot be combined with `static` or `viewScript`, `phpOnly` with any script option, and `attributes` needs `phpOnly`; such a call returns an error and writes nothing.',
      inputSchema: {
        targetDir,
        force,
        name: z.string().describe('Human-readable block name, e.g. "Hero"'),
        namespace: z
          .string()
          .describe('Block namespace, usually the theme slug, e.g. "strata-basic"'),
        category: z.string().default('common').describe('Block category, e.g. "common", "media"'),
        styleFramework: z
          .enum(['none', 'tailwind', 'unocss'])
          .default('none')
          .describe('CSS utility framework to scaffold against'),
        js: z
          .boolean()
          .optional()
          .describe('Write plain JavaScript (index.js, edit.jsx) instead of TypeScript'),
        static: z
          .boolean()
          .optional()
          .describe('Static block: save.tsx writes the markup into the post, no render.php'),
        interactive: z
          .boolean()
          .optional()
          .describe(
            'Add a view.ts script module with an Interactivity API store (viewScriptModule)'
          ),
        viewScript: z
          .boolean()
          .optional()
          .describe('Add a view.ts classic front-end script (viewScript)'),
        phpOnly: z
          .boolean()
          .optional()
          .describe(
            'No JavaScript: block.json (supports.autoRegister), render.php and style.css only. Needs WordPress 7.0+'
          ),
        attributes: z
          .array(z.string())
          .optional()
          .describe(
            'With phpOnly: block.json attributes as "name:type" (string, number, integer or boolean), e.g. ["title:string"]'
          ),
      },
      outputSchema,
    },
    async ({
      targetDir,
      force,
      name,
      namespace,
      category,
      styleFramework,
      js,
      static: isStatic,
      interactive,
      viewScript,
      phpOnly,
      attributes,
    }) => {
      let generated: GenerateResult
      try {
        generated = generateBlock({
          name,
          namespace,
          category,
          styleFramework,
          js,
          static: isStatic,
          interactive,
          viewScript,
          phpOnly,
          attributes,
        })
      } catch (error) {
        return {
          isError: true,
          content: [{ type: 'text' as const, text: (error as Error).message }],
        }
      }
      return writeAndReport(targetDir, generated, { force })
    }
  )

  server.registerTool(
    'scaffold_component',
    {
      title: 'Scaffold a PHP component',
      description:
        'Generates a StrataWP PHP component class implementing ComponentInterface under inc/Components/<Name>.php.',
      inputSchema: {
        targetDir,
        force,
        name: z.string().describe('PascalCase component name, e.g. "Analytics"'),
        type: z
          .enum(['service', 'feature', 'integration', 'custom'])
          .describe('Component archetype'),
        namespace: z.string().describe('PHP root namespace, e.g. "StrataBasic"'),
      },
      outputSchema,
    },
    async ({ targetDir, force, name, type, namespace }) => {
      const generated = generateComponent({ name, type, namespace })
      return writeAndReport(targetDir, generated, { force })
    }
  )

  server.registerTool(
    'scaffold_template',
    {
      title: 'Scaffold an FSE template',
      description:
        'Generates a Full Site Editing block template under templates/<slug>.html. A page, single or custom template whose name is not in the WordPress template hierarchy is also registered in the theme.json customTemplates list, so editors can choose it.',
      inputSchema: {
        targetDir,
        force,
        name: z.string().describe('Template name, e.g. "About"'),
        type: z
          .enum(['page', 'single', 'archive', '404', 'home', 'search', 'custom'])
          .describe('WordPress template type'),
        themeSlug: z
          .string()
          .optional()
          .describe('Not used any more: template parts come from the active theme'),
        description: z.string().optional().describe('Optional template description'),
      },
      outputSchema,
    },
    async ({ targetDir, force, name, type, description }) => {
      const read = await readThemeJson(targetDir)
      if ('refused' in read) return read.refused
      const { themeJson } = read
      const generated = generateTemplate({ name, type, description, themeJson })
      return writeAndReport(targetDir, generated, {
        force,
        edits: themeJson === undefined ? [] : ['theme.json'],
      })
    }
  )

  server.registerTool(
    'scaffold_part',
    {
      title: 'Scaffold a template part',
      description:
        'Generates a block template part under parts/<slug>.html and registers it in the theme.json templateParts list (area header, footer or uncategorized, from the type).',
      inputSchema: {
        targetDir,
        force,
        name: z.string().describe('Part name, e.g. "Sidebar"'),
        type: z
          .enum(['header', 'footer', 'sidebar', 'content', 'custom'])
          .describe('Part type: header and footer map to those areas, the rest to uncategorized'),
      },
      outputSchema,
    },
    async ({ targetDir, force, name, type }) => {
      const read = await readThemeJson(targetDir)
      if ('refused' in read) return read.refused
      const { themeJson } = read
      const generated = generatePart({ name, type, themeJson })
      return writeAndReport(targetDir, generated, {
        force,
        edits: themeJson === undefined ? [] : ['theme.json'],
      })
    }
  )

  server.registerTool(
    'scaffold_pattern',
    {
      title: 'Scaffold a block pattern',
      description:
        'Generates a block pattern under patterns/<slug>.php: a header (Title, Slug <textDomain>/<slug>, Categories, optional Block Types and Inserter: no) and starter markup in native blocks with strings translated through esc_html_e() in the text domain.',
      inputSchema: {
        targetDir,
        force,
        name: z.string().describe('Pattern name, e.g. "Newsletter Signup"'),
        textDomain: z
          .string()
          .describe(
            "The theme's text domain (style.css Text Domain), used as the slug namespace and for gettext"
          ),
        categories: z
          .array(z.string())
          .optional()
          .describe('Pattern category slugs, e.g. ["call-to-action"]. Defaults to ["featured"]'),
        blockTypes: z
          .array(z.string())
          .optional()
          .describe('Block Types header, e.g. ["core/post-content"]'),
        inserter: z
          .boolean()
          .optional()
          .describe('false hides the pattern from the inserter (Inserter: no)'),
      },
      outputSchema,
    },
    async ({ targetDir, force, name, textDomain, categories, blockTypes, inserter }) => {
      let generated: GenerateResult
      try {
        generated = generatePattern({ name, textDomain, categories, blockTypes, inserter })
      } catch (error) {
        return {
          isError: true,
          content: [{ type: 'text' as const, text: (error as Error).message }],
        }
      }
      return writeAndReport(targetDir, generated, { force })
    }
  )

  const themeTypeSchema = z.enum([...THEME_TYPES] as [string, ...string[]])

  server.registerTool(
    'review_theme',
    {
      title: 'Review a theme against the WordPress.org theme guidelines',
      description:
        'Runs the StrataWP theme review (read-only) on a theme directory and returns structured findings. It approximates the WordPress.org theme guidelines with static checks and is not a certification. `coreBlocks` names the @wordpress/block-library version whose block definitions the markup was checked against. `passed` is false when there are errors, or warnings when `strict` is true.',
      inputSchema: {
        themeDir: z.string().describe('Absolute path to the theme directory to review'),
        type: themeTypeSchema
          .optional()
          .describe('Override the detected theme type: block, classic or hybrid'),
        strict: z.boolean().optional().describe('Treat warnings as failures in `passed`'),
      },
      outputSchema: {
        themeType: themeTypeSchema,
        typeSource: z.enum(['detected', 'override']),
        passed: z.boolean(),
        summary: z.object({ errors: z.number(), warnings: z.number(), infos: z.number() }),
        findings: z.array(
          z.object({
            ruleId: z.string(),
            severity: z.enum(['error', 'warning', 'info']),
            message: z.string(),
            file: z.string().optional(),
            line: z.number().optional(),
          })
        ),
        coreBlocks: z
          .object({ source: z.string(), version: z.string() })
          .describe('The core block snapshot THEME-015 checks markup against'),
        disclaimer: z.string(),
      },
    },
    async ({ themeDir, type, strict }) => {
      try {
        const report = reviewTheme(themeDir, {
          type: type as (typeof THEME_TYPES)[number] | undefined,
        })
        const passed = exitCodeFor(report, strict ?? false) === 0
        return {
          structuredContent: {
            themeType: report.themeType,
            typeSource: report.typeSource,
            passed,
            summary: report.summary,
            findings: report.findings,
            coreBlocks: report.coreBlocks,
            disclaimer: report.disclaimer,
          },
          content: [{ type: 'text' as const, text: formatReport(report) }],
        }
      } catch (error) {
        return {
          isError: true,
          content: [
            { type: 'text' as const, text: error instanceof Error ? error.message : String(error) },
          ],
        }
      }
    }
  )

  server.registerTool(
    'detect_theme_type',
    {
      title: 'Detect whether a theme is block, classic, or hybrid',
      description:
        'Read-only. Classifies a theme directory as block, classic or hybrid (both block templates and PHP templates) and says whether the answer was detected or came from a stratawp.themeType override in package.json.',
      inputSchema: {
        themeDir: z.string().describe('Absolute path to the theme directory'),
      },
      outputSchema: {
        themeType: themeTypeSchema,
        typeSource: z.enum(['detected', 'override']),
      },
    },
    async ({ themeDir }) => {
      try {
        const result = detectTheme(themeDir)
        return {
          structuredContent: { themeType: result.themeType, typeSource: result.typeSource },
          content: [{ type: 'text' as const, text: `${result.themeType} (${result.typeSource})` }],
        }
      } catch (error) {
        return {
          isError: true,
          content: [
            { type: 'text' as const, text: error instanceof Error ? error.message : String(error) },
          ],
        }
      }
    }
  )

  const planItemSchema = z.object({
    key: z.string(),
    kind: z.enum(['template', 'part', 'pattern', 'styles']),
    slug: z.string().nullable(),
    file: z.string(),
    classification: z.object({
      status: z.enum(['in-step', 'bake', 'clear', 'conflict', 'skipped']),
      basis: z.enum(['equal', 'manifest', 'first-contact']),
      suggested: z.boolean(),
      reason: z.string(),
    }),
    dbModifiedGmt: z.string(),
    fileCommittedAt: z.string().nullable(),
    references: z.array(z.any()),
    origin: z.string().nullable(),
    plugin: z.string().nullable(),
    refreshMenus: z.array(z.number()).optional(),
  })

  server.registerTool(
    'bake_plan',
    {
      title: "Plan a bake: compare a local site's Site Editor edits with the theme files",
      description:
        "Read-only. Reads Site Editor templates, template parts, synced patterns and Global Styles from a LOCAL environment (type \"local\" in the theme's deploy config, read through WP-CLI) and reports how they differ from the theme files. It only reads local environments: for remote sites run `stratawp bake:plan <env>` yourself. It runs the `wpCli` command configured in that theme's `.stratawp-deploy.json` (a read-only `wp eval`) only when that command is exactly `wp` (found on PATH) or is listed in the comma-separated STRATAWP_MCP_ALLOWED_WP_CLI environment variable of the MCP server; otherwise it returns an error. themeDir must be inside the workspace root (STRATAWP_MCP_ROOT, or the server working directory), and the environment's wpPath inside the workspace root or a directory listed in the comma-separated STRATAWP_MCP_ALLOWED_WP_PATHS environment variable, after resolving symlinks; otherwise it returns an error. It writes nothing to the site or the theme. notBaked lists every pattern bake will not write, with the reason: synced patterns it refuses, and every unsynced pattern (bake only writes synced ones).",
      inputSchema: {
        themeDir: z.string().describe('Absolute path to the theme directory'),
        environment: z.string().describe('Name of a deploy environment of type "local"'),
        only: z
          .array(z.enum(['templates', 'parts', 'patterns', 'styles']))
          .optional()
          .describe('Limit the plan to these kinds; defaults to all'),
      },
      outputSchema: {
        environment: z.string(),
        theme: z.string(),
        site: z.object({
          homeUrl: z.string(),
          wpVersion: z.string(),
          activeStylesheet: z.string(),
        }),
        items: z.array(planItemSchema),
        notBaked: z.array(
          z.object({
            kind: z.enum(['synced-pattern', 'unsynced-pattern']),
            title: z.string(),
            reason: z.string(),
          })
        ),
        patterns: z.array(
          z.object({ id: z.number(), key: z.string(), slug: z.string(), status: z.string() })
        ),
        otherThemes: z.array(z.object({ type: z.string(), slug: z.string(), theme: z.string() })),
        openMenus: z.array(
          z.object({ id: z.number(), title: z.string(), inlinedInto: z.array(z.string()) })
        ),
        openFlags: z.array(
          z.object({
            key: z.string(),
            file: z.string(),
            kind: z.string(),
            line: z.number(),
            detail: z.string(),
          })
        ),
        driftCount: z.number(),
        warnings: z.array(z.string()),
        fonts: z.object({ needed: z.array(z.string()), unused: z.array(z.string()) }),
        styleVariation: z.string().nullable(),
      },
    },
    async ({ themeDir, environment, only }) => {
      try {
        if (!isAbsolute(themeDir)) {
          throw new BakeError(`themeDir must be an absolute path (got "${themeDir}").`)
        }
        await confineThemeDir(themeDir)
        await assertThemeDir(themeDir)
        let env = await loadBakeEnvironment(themeDir, environment, { loadDotEnv: false })
        if (env.kind !== 'local') {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: 'bake_plan only reads local environments; run `stratawp bake:plan <env>` yourself for remote sites',
              },
            ],
          }
        }
        const command = env.wpCli.join(' ')
        if (!allowedWpCliCommands().includes(command)) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: `bake_plan will not run the WP-CLI command "${command}" from environment "${environment}": only "wp" on PATH is allowed by default. To allow it, add it to the STRATAWP_MCP_ALLOWED_WP_CLI environment variable of the MCP server (comma-separated, for example STRATAWP_MCP_ALLOWED_WP_CLI="${command}").`,
              },
            ],
          }
        }
        if (env.wpPath !== undefined) {
          env = { ...env, wpPath: await confineWpPath(env.wpPath, environment) }
        }
        const manifest = await readManifest(themeDir)
        const snapshot = await (deps.readSite ?? readSite)(env, basename(themeDir))
        const plan = await buildPlan({
          environment,
          themeDir,
          snapshot,
          manifest,
          only: only as OnlyKind[] | undefined,
          committedAt: (rel) => fileCommittedAt(themeDir, rel),
          inGit: () => isGitRepo(themeDir),
        })
        return {
          structuredContent: { ...plan },
          content: [{ type: 'text' as const, text: formatPlanText(plan) }],
        }
      } catch (error) {
        const text =
          error instanceof BakeError || error instanceof Error ? error.message : String(error)
        return { isError: true, content: [{ type: 'text' as const, text }] }
      }
    }
  )

  server.registerTool(
    'capture_screenshots',
    {
      title: 'Capture viewport screenshots of a running site',
      description:
        'Opens a running WordPress site in headless Chromium and returns viewport-sized PNG screenshots (not full-page) as image content. Read-only: it sends GET requests to the site and writes no files. Limits: at most 6 images per call (routes x widths) and at most 2 widths. Defaults: routes "/" and a 404 page; widths 1280 and 390. The site must already be running (for example wp-env on http://localhost:8888). Any http(s) URL is accepted, not only localhost (including remote and LAN hosts); the site\'s own redirects are followed.',
      inputSchema: {
        baseUrl: z
          .string()
          .describe('Base URL of the running site, http or https, e.g. http://localhost:8888'),
        routes: z
          .array(z.string())
          .optional()
          .describe('Site paths that start with "/"; defaults to "/" and a 404 route'),
        widths: z
          .array(z.number().int())
          .optional()
          .describe('Viewport widths in pixels, at most 2; defaults to 1280 and 390'),
      },
      outputSchema: {
        captured: z.array(
          z.object({
            route: z.string(),
            width: z.number(),
            name: z.string(),
            bytes: z.number(),
          })
        ),
        failures: z.array(z.object({ route: z.string(), width: z.number(), message: z.string() })),
      },
    },
    async ({ baseUrl, routes, widths }) => {
      try {
        const options = resolveCaptureOptions({ baseUrl, routes, widths }, {})
        if (options.widths.length > MAX_WIDTHS_PER_CALL) {
          throw new ScreenshotOptionsError(
            `at most ${MAX_WIDTHS_PER_CALL} widths per call (got ${options.widths.length})`
          )
        }
        const total = options.routes.length * options.widths.length
        if (total > MAX_SCREENSHOTS_PER_CALL) {
          throw new ScreenshotOptionsError(
            `at most ${MAX_SCREENSHOTS_PER_CALL} screenshots per call (got ${total}: ${options.routes.length} routes x ${options.widths.length} widths)`
          )
        }

        const result = await (deps.capturePages ?? capturePages)(options)
        const failureLines = result.failures.map(
          (failure) => `FAILED ${failure.route} at ${failure.width}px: ${failure.message}`
        )
        if (result.shots.length === 0) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: ['No screenshots were captured.', ...failureLines].join('\n'),
              },
            ],
          }
        }

        const captured = result.shots.map(({ route, width, name, png }) => ({
          route,
          width,
          name,
          bytes: png.byteLength,
        }))
        return {
          structuredContent: { captured, failures: result.failures },
          content: [
            {
              type: 'text' as const,
              text: [
                `Captured ${captured.length} of ${total} screenshot(s) from ${options.baseUrl}.`,
                ...failureLines,
              ].join('\n'),
            },
            ...result.shots.flatMap((shot) => [
              {
                type: 'text' as const,
                text: `${shot.name} (${shot.route} at ${shot.width}px)`,
              },
              {
                type: 'image' as const,
                data: Buffer.from(shot.png).toString('base64'),
                mimeType: 'image/png',
              },
            ]),
          ],
        }
      } catch (error) {
        return {
          isError: true,
          content: [
            { type: 'text' as const, text: error instanceof Error ? error.message : String(error) },
          ],
        }
      }
    }
  )
}
