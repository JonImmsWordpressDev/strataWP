/**
 * Site font bytes (read with `wp eval`) and font downloads (https only, capped).
 * Nothing here writes to a site, and downloaded bytes are never executed.
 */

import { BakeError } from './errors'
import { phpMarker, runWpEval } from './wp-exec'
import type { WpEvalDeps } from './wp-exec'
import type { BakeEnvironment } from './environment'

export const FONT_FILE_CAP = 5 * 1024 * 1024
export const FONT_TOTAL_CAP = 25 * 1024 * 1024
export const FONT_EXTENSIONS = ['woff2', 'woff', 'ttf', 'otf'] as const

export const FONT_START_MARKER = '<<<STRATAWP-FONTS>>>'
export const FONT_END_MARKER = '<<<END-STRATAWP-FONTS>>>'

const FILE_PATTERN = /^[A-Za-z0-9._-]+$/
const DOWNLOAD_TIMEOUT_MS = 30_000
const MAX_REDIRECTS = 5

function checkNames(files: string[]): void {
  for (const file of files) {
    if (!FILE_PATTERN.test(file) || file === '.' || file === '..') {
      throw new BakeError(
        `Font file name "${file}" has characters outside A-Z, a-z, 0-9, ".", "_" and "-".`
      )
    }
  }
}

/** The run-limit message, shared with the download path in font-fetch. */
export function runLimitMessage(cap: number): string {
  return `the ${cap / 1024 / 1024} MiB font limit for one run was reached`
}

/**
 * The PHP that prints `{ name: base64 | null | { error, size? } }` for each file in the site's
 * font folder: null when the file is not there, `too-large` over FONT_FILE_CAP, and
 * `over-budget` once the files read so far and this one would pass `budget` bytes. Each size is
 * checked before the file is read, so an over-budget run never sends the rest.
 */
export function buildFontFilesCode(files: string[], budget: number = FONT_TOTAL_CAP): string {
  checkNames(files)
  if (!Number.isSafeInteger(budget) || budget < 0) {
    throw new BakeError(`The font budget ${budget} is not a whole number of bytes.`)
  }
  return String.raw`
$stratawp_files  = array( ${files.map((f) => JSON.stringify(f)).join(', ')} );
$stratawp_budget = ${budget};
$stratawp_total  = 0;
$stratawp_over   = false;
$stratawp_dir    = function_exists( 'wp_get_font_dir' ) ? wp_get_font_dir() : array();
$stratawp_root   = isset( $stratawp_dir['path'] ) ? realpath( $stratawp_dir['path'] ) : false;
$stratawp_out    = array();
foreach ( $stratawp_files as $stratawp_name ) {
	$stratawp_out[ $stratawp_name ] = null;
	if ( false === $stratawp_root ) {
		continue;
	}
	$stratawp_real = realpath( $stratawp_root . DIRECTORY_SEPARATOR . $stratawp_name );
	if ( false === $stratawp_real || ! str_starts_with( $stratawp_real, $stratawp_root . DIRECTORY_SEPARATOR ) || ! is_file( $stratawp_real ) ) {
		continue;
	}
	$stratawp_size = filesize( $stratawp_real );
	if ( false === $stratawp_size ) {
		continue;
	}
	if ( $stratawp_size > ${FONT_FILE_CAP} ) {
		$stratawp_out[ $stratawp_name ] = array( 'error' => 'too-large', 'size' => $stratawp_size );
		continue;
	}
	if ( $stratawp_over || $stratawp_total + $stratawp_size > $stratawp_budget ) {
		$stratawp_over                  = true;
		$stratawp_out[ $stratawp_name ] = array( 'error' => 'over-budget' );
		continue;
	}
	$stratawp_bytes = file_get_contents( $stratawp_real );
	if ( false !== $stratawp_bytes ) {
		$stratawp_total                += strlen( $stratawp_bytes );
		$stratawp_out[ $stratawp_name ] = base64_encode( $stratawp_bytes );
	}
}
echo ${phpMarker(FONT_START_MARKER)} . wp_json_encode( (object) $stratawp_out ) . ${phpMarker(FONT_END_MARKER)};
`
}

/**
 * Bytes (or an Error) per file. Throws only when the script itself fails. `budget` caps the
 * bytes the site sends in one run (FONT_TOTAL_CAP by default).
 */
export async function readSiteFontFiles(
  env: BakeEnvironment,
  files: string[],
  deps: WpEvalDeps = {},
  budget: number = FONT_TOTAL_CAP
): Promise<Map<string, Buffer | Error>> {
  const code = buildFontFilesCode(files, budget)
  const result = new Map<string, Buffer | Error>()
  if (files.length === 0) return result
  const stdout = await runWpEval(env, code, deps)
  const start = stdout.indexOf(FONT_START_MARKER)
  const end = stdout.lastIndexOf(FONT_END_MARKER)
  if (start === -1 || end < start + FONT_START_MARKER.length) {
    throw new BakeError(`Environment "${env.name}" returned no font data.`)
  }
  let data: Record<string, unknown>
  try {
    data = JSON.parse(stdout.slice(start + FONT_START_MARKER.length, end))
  } catch {
    throw new BakeError(`Environment "${env.name}" returned font data that is not valid JSON.`)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new BakeError(`Environment "${env.name}" returned font data with an unexpected shape.`)
  }
  const tooLarge = (file: string) =>
    new Error(`Font file "${file}" is larger than ${FONT_FILE_CAP / 1024 / 1024} MiB.`)
  for (const file of files) {
    const value = Object.prototype.hasOwnProperty.call(data, file) ? data[file] : undefined
    const error =
      value !== null && typeof value === 'object' ? (value as { error?: unknown }).error : null
    if (error === 'too-large') {
      result.set(file, tooLarge(file))
      continue
    }
    if (error === 'over-budget') {
      result.set(file, new Error(runLimitMessage(budget)))
      continue
    }
    if (typeof value !== 'string') {
      result.set(file, new Error(`Font file "${file}" was not found on "${env.name}".`))
      continue
    }
    const bytes = Buffer.from(value, 'base64')
    result.set(file, bytes.length > FONT_FILE_CAP ? tooLarge(file) : bytes)
  }
  return result
}

/** Download one font over https. No cookies or credentials; the cap is enforced while streaming. */
export async function downloadFont(
  url: string,
  deps: { fetch?: typeof fetch; timeoutMs?: number } = {}
): Promise<Buffer> {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new BakeError(`Font URL "${url}" is not a valid URL.`)
  }
  if (parsed.protocol !== 'https:') {
    throw new BakeError(`Font URL "${url}" is not https; only https downloads are allowed.`)
  }
  const fetchFn = deps.fetch ?? fetch
  const timeoutMs = deps.timeoutMs ?? DOWNLOAD_TIMEOUT_MS
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const tooBig = () =>
    new BakeError(`Font "${url}" is larger than ${FONT_FILE_CAP / 1024 / 1024} MiB.`)
  try {
    let current = parsed
    let response = await fetchFn(current.href, {
      credentials: 'omit',
      redirect: 'manual',
      signal: controller.signal,
    })
    // Follow redirects by hand so every hop stays on https.
    for (let hops = 0; response.status >= 300 && response.status < 400; hops++) {
      const location = response.headers.get('location')
      if (!location) break
      if (hops >= MAX_REDIRECTS) {
        throw new BakeError(`Font "${url}" redirected more than ${MAX_REDIRECTS} times.`)
      }
      let next: URL
      try {
        next = new URL(location, current)
      } catch {
        throw new BakeError(`Font "${url}" redirected to an invalid location.`)
      }
      if (next.protocol !== 'https:') {
        throw new BakeError(`Font "${url}" redirected to a non-https URL; only https is allowed.`)
      }
      current = next
      response = await fetchFn(current.href, {
        credentials: 'omit',
        redirect: 'manual',
        signal: controller.signal,
      })
    }
    if (!response.ok) {
      throw new BakeError(`Font "${url}" could not be downloaded: HTTP ${response.status}.`)
    }
    const declared = Number(response.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > FONT_FILE_CAP) throw tooBig()
    const chunks: Uint8Array[] = []
    let total = 0
    if (response.body) {
      const reader = response.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        total += value.length
        if (total > FONT_FILE_CAP) {
          await reader.cancel()
          throw tooBig()
        }
        chunks.push(value)
      }
    }
    return Buffer.concat(chunks)
  } catch (error) {
    if (error instanceof BakeError) throw error
    const reason = controller.signal.aborted
      ? `timed out after ${timeoutMs / 1000} s`
      : (error as Error)?.message || 'the request failed'
    throw new BakeError(`Font "${url}" could not be downloaded: ${reason}.`)
  } finally {
    clearTimeout(timer)
  }
}
