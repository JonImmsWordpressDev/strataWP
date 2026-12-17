import type { Plugin, UserConfig } from 'vite'

/**
 * Origins a local WordPress site is served from: localhost and *.localhost,
 * the .local and .test domains Local, MAMP and Valet use, DDEV and Lando, and
 * loopback addresses, on any port. Pages on these origins may load module
 * scripts from the dev server; other websites cannot read its responses.
 */
export const LOCAL_DEV_ORIGIN =
  /^https?:\/\/(?:(?:[a-z0-9-]+\.)*localhost|(?:[a-z0-9-]+\.)+(?:local|test|ddev\.site|lndo\.site)|127\.0\.0\.1|\[::1\])(?::\d+)?$/i

/** Vite's own `server.fs.deny` default, kept when the theme sets none. */
export const VITE_DEFAULT_DENY = ['.env', '.env.*', '*.{crt,pem}', '**/.git/**']

/**
 * Files the dev server never serves, whatever `server.cors` allows. The theme
 * folder is Vite's root, so without this a request for
 * `/.stratawp-deploy.json` would return deploy settings and credentials.
 */
export const STRATAWP_DENY = [
  '.stratawp-*.json',
  '**/.stratawp-*/**',
  '.stratawp-bake-staging/**',
  'auth.json',
  '*.sql',
  '*.sql.gz',
]

/**
 * Keep the dev server from handing theme files to other websites:
 * - `server.cors` defaults to local WordPress origins instead of any origin
 *   (a theme that sets `server.cors` keeps its own value);
 * - StrataWP's config files, `.env` files and SQL dumps are never served;
 * - `server.cors: true` gets a warning, because it lets any website read the
 *   dev server's responses.
 */
export function strataWPDevServerSecurity(): Plugin {
  return {
    name: 'stratawp:dev-server-security',

    config(config) {
      const server = config.server ?? {}
      const result: UserConfig = {
        server: {
          // Vite concatenates arrays when merging: a theme's own deny list
          // gets ours added; without one, keep Vite's defaults too.
          fs: { deny: server.fs?.deny ? STRATAWP_DENY : [...VITE_DEFAULT_DENY, ...STRATAWP_DENY] },
        },
      }
      if (server.cors === undefined) {
        result.server!.cors = { origin: LOCAL_DEV_ORIGIN }
      }
      return result
    },

    configResolved(config) {
      if (config.command === 'serve' && config.server.cors === true) {
        config.logger.warn(
          '[stratawp] server.cors is true, so any website you visit while the dev server runs ' +
            "can read the files it serves. Remove it from vite.config.ts: StrataWP allows your local site's origin by default."
        )
      }
    },
  }
}
