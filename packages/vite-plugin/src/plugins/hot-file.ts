import fs from 'node:fs'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'
import type { DevServerOptions } from '../types'

interface DevServerUrlInput {
  /** The `devServer.url` option. */
  override?: string
  /** Vite's `server.origin`. */
  origin?: string
  https?: boolean
  /** The port the server is listening on. */
  port?: number
}

/**
 * The URL the browser should load dev assets from, without a trailing slash.
 * The `devServer.url` option wins (for Docker, where the browser and Vite see
 * different hosts), then Vite's `server.origin` when the config sets one, then
 * localhost and the port the server is listening on.
 */
export function resolveDevServerUrl(input: DevServerUrlInput): string {
  const url =
    input.override?.trim() ||
    input.origin?.trim() ||
    `${input.https ? 'https' : 'http'}://localhost:${input.port ?? 5173}`

  return url.replace(/\/+$/, '')
}

/**
 * The port a localhost `server.origin` names when it is not the port the
 * server is listening on, else null. Other hosts (Docker, a proxy) are left alone.
 */
export function staleOriginPort(origin: string, port: number | undefined): number | null {
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return null
  }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || port === undefined) {
    return null
  }
  const originPort = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80))
  return originPort === port ? null : originPort
}

/**
 * Write `<outDir>/hot` with the dev-server URL while `vite` serves, and
 * delete it when the server stops. Core's Assets component reads the file
 * (in a `local` environment only) to load the theme from the dev server,
 * so WordPress never has to make an HTTP request to find it.
 */
export function strataWPHotFile(options: DevServerOptions = {}): Plugin {
  let hotFile = ''

  const remove = () => {
    try {
      fs.rmSync(hotFile, { force: true })
    } catch {
      // Already gone or not writable: nothing to clean up.
    }
  }
  const exitOnSignal = () => process.exit()
  const signals: NodeJS.Signals[] = ['SIGINT', 'SIGTERM', 'SIGHUP']

  return {
    name: 'stratawp:hot-file',
    apply: 'serve',

    configResolved(config) {
      hotFile = path.resolve(config.root, options.hotFile ?? path.join(config.build.outDir, 'hot'))
    },

    configureServer(server: ViteDevServer) {
      server.httpServer?.once('listening', () => {
        // The bound port, not server.port: Vite moves to the next free port
        // unless strictPort is set.
        const address = server.httpServer?.address() as AddressInfo | string | null | undefined
        const port =
          typeof address === 'object' && address ? address.port : server.config.server.port
        const origin = server.config.server.origin
        const url = resolveDevServerUrl({
          override: options.url,
          origin,
          https: Boolean(server.config.server.https),
          port,
        })

        if (origin) {
          const stale = staleOriginPort(origin, port)
          if (stale !== null && !options.url) {
            server.config.logger.warn(
              `[stratawp] server.origin is ${origin}, but the dev server is on port ${port}, so ` +
                `WordPress loads assets from port ${stale}. Remove server.origin from vite.config.ts.`
            )
          }
        } else {
          // Asset URLs in CSS must point at the dev server, not the WordPress
          // site. Vite reads server.origin per request, so setting it here
          // follows --port and the port fallback.
          server.config.server.origin = url
        }

        fs.mkdirSync(path.dirname(hotFile), { recursive: true })
        fs.writeFileSync(hotFile, url)
      })

      // The file must not outlive the server, or WordPress would keep
      // pointing the site at a dev server that is gone.
      process.on('exit', remove)
      for (const signal of signals) process.on(signal, exitOnSignal)

      server.httpServer?.once('close', () => {
        remove()
        process.off('exit', remove)
        for (const signal of signals) process.off(signal, exitOnSignal)
      })
    },
  }
}
