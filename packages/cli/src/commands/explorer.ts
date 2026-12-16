export interface ExplorerCliOptions {
  port?: string
  host?: string
  open?: boolean
}

export interface ExplorerStartOptions {
  port: number
  host?: string
  open: boolean
}

type ExplorerModule = { startCommand: (options: ExplorerStartOptions) => unknown }

export interface ExplorerDeps {
  load?: () => Promise<ExplorerModule>
}

export const EXPLORER_MISSING_MESSAGE =
  'The component explorer is an optional add-on. Install it next to the CLI: ' +
  '`pnpm add -D @stratawp/explorer` in your theme, or `npm install -g @stratawp/explorer` ' +
  'if the CLI is installed globally.'

export function toStartOptions(options: ExplorerCliOptions): ExplorerStartOptions {
  return {
    port: options.port ? parseInt(options.port, 10) : 3000,
    host: options.host,
    open: options.open !== false,
  }
}

/** True when the error is Node failing to find @stratawp/explorer itself, not one of its imports. */
export function isExplorerMissing(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const { code, message } = error as { code?: unknown; message?: unknown }
  if (code !== 'ERR_MODULE_NOT_FOUND' && code !== 'MODULE_NOT_FOUND') return false
  return typeof message === 'string' && /['"]@stratawp\/explorer['"]/.test(message)
}

/**
 * `stratawp explorer`. The explorer (Express, Vite, React) is an optional peer
 * dependency, loaded only when this command runs, so other commands never
 * install it.
 */
export async function startExplorer(
  options: ExplorerCliOptions,
  deps: ExplorerDeps = {}
): Promise<void> {
  const load = deps.load ?? (() => import('@stratawp/explorer') as Promise<ExplorerModule>)
  let explorer: ExplorerModule
  try {
    explorer = await load()
  } catch (error) {
    if (!isExplorerMissing(error)) throw error
    console.error(EXPLORER_MISSING_MESSAGE)
    process.exitCode = 1
    return
  }
  await explorer.startCommand(toStartOptions(options))
}
