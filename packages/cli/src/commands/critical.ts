import Beasties from 'beasties'
import postcss from 'postcss'
import fs from 'node:fs/promises'
import path from 'node:path'
import chalk from 'chalk'

export interface CriticalOptions {
  url?: string[]
  dist?: string
  out?: string
}

export interface CriticalDeps {
  fetch?: (url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>
  cwd?: string
}

export const DEFAULT_URL = 'http://localhost:8888/'

/**
 * Point the theme's built stylesheet links (`.../dist/css/*.css`) at paths
 * relative to the dist directory, so beasties reads them from disk instead of
 * fetching them. WordPress prints enqueued stylesheets with single quotes, so
 * either quote is accepted.
 */
export function rewriteThemeStylesheets(html: string): { html: string; count: number } {
  let count = 0
  const rewritten = html.replace(
    /href=(["'])[^"']*\/dist\/(css\/[^"'?]+)(\?[^"']*)?\1/g,
    (_, quote: string, file: string) => {
      count++
      return `href=${quote}${file}${quote}`
    }
  )
  return { html: rewritten, count }
}

function styleBlocks(markup: string): string[] {
  return [...markup.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1].trim())
}

/**
 * A selector that is only a `:where()` or `:is()` list, or a `:not()`. Beasties
 * strips pseudo-classes before it looks for a match, so nothing is left of
 * these and it would leave their rules out even when the page uses them.
 */
const ARGS = String.raw`(?:[^()]|\([^()]*\))*`
const PSEUDO_ONLY_SELECTOR = new RegExp(
  String.raw`^:(?:(?:where|is)\(${ARGS},${ARGS}\)|not\(${ARGS}\))(?:::?[\w-]+(?:\(${ARGS}\))?)*$`
)

/**
 * Above-the-fold CSS for one rendered page. The page already carries
 * WordPress's own inline <style> blocks, so the critical CSS is whatever
 * beasties added that was not in the page.
 */
export async function extractCritical(html: string, distDir: string): Promise<string> {
  const beasties = new Beasties({
    path: distDir,
    reduceInlineStyles: false,
    pruneSource: false,
    compress: true,
    logLevel: 'silent',
    allowRules: [PSEUDO_ONLY_SELECTOR],
  })
  const processed = await beasties.process(html)
  const existing = new Set(styleBlocks(html))
  return styleBlocks(processed)
    .filter((css) => css && !existing.has(css))
    .join('')
}

/**
 * Merge the critical CSS of several pages into one minified sheet. Each input
 * is a subset of the same stylesheet in its source order, so a rule new to a
 * later page goes right after the last rule it shares with the merged result,
 * and rules already present are not repeated.
 */
export function mergeCriticalCss(sheets: string[]): string {
  const merged: string[] = []
  for (const sheet of sheets) {
    if (!sheet.trim()) continue
    let insertAt = 0
    postcss.parse(sheet).each((node) => {
      if (node.type === 'comment') return
      node.raws.before = ''
      const text = node.toString()
      const found = merged.indexOf(text)
      if (found === -1) {
        merged.splice(insertAt, 0, text)
        insertAt++
      } else if (found >= insertAt) {
        insertAt = found + 1
      }
    })
  }
  return merged.join('')
}

/**
 * `stratawp critical`: fetch rendered pages, extract their above-the-fold CSS
 * from the built stylesheet with beasties, and write the merged result to
 * dist/critical/critical.css, which core's CriticalCss component inlines.
 */
export async function criticalCommand(
  options: CriticalOptions,
  deps: CriticalDeps = {}
): Promise<void> {
  const fetchPage = deps.fetch ?? ((url: string) => fetch(url))
  const cwd = deps.cwd ?? process.cwd()
  const urls = options.url?.length
    ? options.url
    : [process.env.WP_BASE_URL ? process.env.WP_BASE_URL : DEFAULT_URL]
  const distDir = path.resolve(cwd, options.dist ?? 'dist')
  const outFile = path.resolve(cwd, options.out ?? path.join(distDir, 'critical', 'critical.css'))

  try {
    await fs.access(path.join(distDir, 'css'))
  } catch {
    console.error(
      chalk.red(`No built stylesheets in ${path.join(distDir, 'css')}. Run the build first.`)
    )
    process.exitCode = 1
    return
  }

  const sheets: string[] = []
  for (const url of urls) {
    let html: string
    try {
      const res = await fetchPage(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      html = await res.text()
    } catch (error) {
      console.error(chalk.red(`Could not fetch ${url}: ${(error as Error).message}`))
      process.exitCode = 1
      return
    }

    const { html: rewritten, count } = rewriteThemeStylesheets(html)
    if (count === 0) {
      console.error(
        chalk.red(`No theme stylesheet (dist/css/*.css) found in ${url}. Is the theme active?`)
      )
      process.exitCode = 1
      return
    }

    const css = await extractCritical(rewritten, distDir)
    console.log(`${url}: ${css.length} bytes`)
    sheets.push(css)
  }

  const critical = mergeCriticalCss(sheets)
  if (!critical) {
    console.error(chalk.red('No critical CSS extracted.'))
    process.exitCode = 1
    return
  }

  await fs.mkdir(path.dirname(outFile), { recursive: true })
  await fs.writeFile(outFile, critical)
  console.log(
    chalk.green(`Critical CSS: ${critical.length} bytes -> ${path.relative(cwd, outFile)}`)
  )
}
