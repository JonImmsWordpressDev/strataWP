/**
 * Read a site's Site Editor items with `wp eval`, locally or over SSH.
 * Read-only: the PHP only calls read functions.
 */

import type { BakeEnvironment } from './environment'
import { BakeError } from './errors'
import { END_MARKER, READER_PHP, READER_VERSION, START_MARKER } from './reader-script'
import { phpMarker, runWpEval } from './wp-exec'
import type { WpEvalDeps } from './wp-exec'

export type { Exec, RunRemote } from './wp-exec'

export { READER_VERSION }

export interface SiteItem {
  type: 'wp_template' | 'wp_template_part'
  slug: string
  title: string
  content: string
  modifiedGmt: string // ISO 8601 UTC
  area: string | null
  origin: string | null
  plugin: string | null
}

export interface SiteFontFace {
  fontWeight: string
  fontStyle: string
  src: string // first src as stored
  file: string | null // basename when src is under wp_get_font_dir()['url'], else null
}

export interface SiteFont {
  slug: string
  name: string
  fontFamily: string // CSS font-family value
  faces: SiteFontFace[]
}

/** A post that uses a synced pattern through a `core/block` ref. */
export interface PatternUse {
  id: number
  type: string
  slug: string
  /** True only for this theme's templates and parts. */
  ownTheme: boolean
}

/** A published synced pattern (`wp_block`). */
export interface SyncedPattern {
  id: number
  slug: string
  title: string
  content: string
  modifiedGmt: string // ISO 8601 UTC
  /** Posts that use it, the pattern itself excluded. Trashed posts, auto-drafts and revisions are left out. */
  usedBy: PatternUse[]
}

/** A published unsynced pattern (`wp_block` with `wp_pattern_sync_status` "unsynced"). Bake never writes these. */
export interface UnsyncedPattern {
  id: number
  slug: string
  title: string
}

export interface SiteSnapshot {
  readerVersion: 2
  site: { homeUrl: string; wpVersion: string; activeStylesheet: string }
  theme: string
  templates: SiteItem[]
  globalStyles: { content: string; modifiedGmt: string } | null
  /** The Global Styles record's post title when it names a variation, else null. */
  styleVariation: string | null
  fonts: SiteFont[]
  navigation: Array<{ id: number; title: string; content: string; modifiedGmt: string }>
  syncedPatterns: SyncedPattern[]
  /** Missing in snapshots from older readers; read it as empty. */
  unsyncedPatterns?: UnsyncedPattern[]
  otherThemes: Array<{ type: string; slug: string; theme: string }>
}

const SLUG_PATTERN = /^[A-Za-z0-9._-]+$/

export function buildReaderCode(themeSlug: string): string {
  if (!SLUG_PATTERN.test(themeSlug)) {
    throw new BakeError(
      `Theme slug "${themeSlug}" has characters outside A-Z, a-z, 0-9, ".", "_" and "-".`
    )
  }
  const values: Record<string, string> = {
    __THEME__: JSON.stringify(themeSlug),
    __START__: phpMarker(START_MARKER),
    __END__: phpMarker(END_MARKER),
    __VERSION__: String(READER_VERSION),
  }
  return READER_PHP.replace(/__(?:THEME|START|END|VERSION)__/g, (token) => values[token])
}

export function parseReaderOutput(stdout: string, environment: string): SiteSnapshot {
  const start = stdout.indexOf(START_MARKER)
  const end = stdout.lastIndexOf(END_MARKER)
  if (start === -1 || end < start + START_MARKER.length) {
    throw new BakeError(
      `Environment "${environment}" returned no bake data. Check that WP-CLI can load WordPress there.`
    )
  }
  let data: SiteSnapshot
  try {
    data = JSON.parse(stdout.slice(start + START_MARKER.length, end))
  } catch {
    throw new BakeError(`Environment "${environment}" returned bake data that is not valid JSON.`)
  }
  if (!data || data.readerVersion !== READER_VERSION) {
    throw new BakeError(
      `Environment "${environment}" returned reader version ${String(
        (data as { readerVersion?: unknown } | null)?.readerVersion
      )}; this CLI reads version ${READER_VERSION}.`
    )
  }
  const d = data as unknown as Record<string, unknown>
  const arrays = ['templates', 'navigation', 'syncedPatterns', 'otherThemes', 'fonts']
  if (
    typeof d.site !== 'object' ||
    d.site === null ||
    arrays.some((key) => !Array.isArray(d[key]))
  ) {
    throw new BakeError(`Environment "${environment}" returned bake data with an unexpected shape.`)
  }
  if (d.unsyncedPatterns !== undefined && !Array.isArray(d.unsyncedPatterns)) {
    throw new BakeError(`Environment "${environment}" returned bake data with an unexpected shape.`)
  }
  return data
}

export async function readSite(
  env: BakeEnvironment,
  themeSlug: string,
  deps: WpEvalDeps = {}
): Promise<SiteSnapshot> {
  const stdout = await runWpEval(env, buildReaderCode(themeSlug), deps)
  return parseReaderOutput(stdout, env.name)
}
