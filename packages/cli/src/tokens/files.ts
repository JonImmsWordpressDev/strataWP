/**
 * Read a theme's token files and write what they generate. Shared by `stratawp tokens` and
 * the Vite plugin's tokens step. Synchronous, node:fs only, no console output.
 */
import fs from 'node:fs'
import path from 'node:path'
import { generateFromTokens } from './generate'
import type { TokenFile } from './dtcg'
import type { GenerateResult } from './generate'

export interface TokenRunOptions {
  /** Theme root. */
  themeDir: string
  /** Token folder, relative to the theme root. Default `tokens`. */
  tokensDir?: string
  /** theme.json, relative to the theme root. Default `theme.json`. */
  themeJson?: string
  /** CSS file to write, relative to the theme root; false writes none. Default false. */
  css?: string | false
  /** Write nothing; report what would change. */
  check?: boolean
}

export interface TokenRunResult extends GenerateResult {
  /** Token files read, relative to the theme root. */
  files: string[]
  /** Files written, relative to the theme root. */
  written: string[]
  /** The token folder does not exist (nothing was generated). */
  missing: boolean
}

const toPosix = (p: string) => p.split(path.sep).join('/')

/**
 * Every `.json` file under the token folder, in path order. Tokens Studio's `$themes.json`
 * and `$metadata.json` describe token sets, not tokens, so they are skipped.
 */
export function readTokenFiles(themeDir: string, tokensDir = 'tokens'): TokenFile[] {
  const root = path.resolve(themeDir, tokensDir)
  const files: TokenFile[] = []
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.name.endsWith('.json') && !entry.name.startsWith('$')) {
        files.push({
          path: toPosix(path.relative(themeDir, full)),
          text: fs.readFileSync(full, 'utf8'),
        })
      }
    }
  }
  if (fs.existsSync(root)) walk(root)
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

/**
 * Generate theme.json presets (and optionally CSS) from a theme's token folder. Nothing is
 * written when a token file has an error, in check mode, or when the output is unchanged.
 *
 * @throws Error when theme.json is missing or not a JSON object.
 */
export function runTokens(options: TokenRunOptions): TokenRunResult {
  const { themeDir, tokensDir = 'tokens', themeJson = 'theme.json', css = false } = options
  const themeJsonPath = path.resolve(themeDir, themeJson)
  if (!fs.existsSync(themeJsonPath)) throw new Error(`${themeJson} not found in ${themeDir}`)
  const before = fs.readFileSync(themeJsonPath, 'utf8')

  const missing = !fs.existsSync(path.resolve(themeDir, tokensDir))
  const files = readTokenFiles(themeDir, tokensDir)
  const result = generateFromTokens(before, files)
  const written: string[] = []
  const failed = result.diagnostics.some((d) => d.level === 'error')

  if (!options.check && !failed && !missing) {
    if (result.themeJson !== before) {
      fs.writeFileSync(themeJsonPath, result.themeJson)
      written.push(toPosix(themeJson))
    }
    if (css) {
      const cssPath = path.resolve(themeDir, css)
      const current = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, 'utf8') : null
      if (current !== result.css) {
        fs.mkdirSync(path.dirname(cssPath), { recursive: true })
        fs.writeFileSync(cssPath, result.css)
        written.push(toPosix(css))
      }
    }
  }
  return { ...result, files: files.map((f) => f.path), written, missing }
}
