/**
 * Synced patterns (`wp_block`) baked into `patterns/<slug>.php`. The file is a PHP header that
 * WordPress reads to register the pattern, then the block markup. Only the markup is compared
 * with the database copy; the file hash covers the header too, so a hand-edited header is noticed.
 */

import fs from 'fs-extra'
import path from 'path'
import { normalise, sha256 } from './hash'

/** The header line that ties a pattern file to the synced pattern it was baked from. */
export const BAKED_FROM = /^\s*\*?\s*Baked from:\s*wp_block\s+(\d+)\s*$/im

export interface PatternFile {
  /** The markup after the header, or the whole text when there is no header. */
  body: string
  /** The `Slug:` header value, or null. */
  slug: string | null
  /** The wp_block ID of a `Baked from:` header, or null. */
  bakedFrom: number | null
}

/**
 * Splits a pattern file into its header values and its markup. The header is a leading
 * `<?php /** ... *\/ ?>` block; the markup starts after the line that closes it.
 */
export function readPatternFile(text: string): PatternFile {
  const m = /^\s*<\?php\s*\/\*\*([\s\S]*?)\*\/\s*\?>[ \t]*\r?\n?/.exec(text)
  if (!m) return { body: text, slug: null, bakedFrom: null }
  const header = m[1]
  const slug = /^\s*\*?\s*Slug:\s*(\S+)/im.exec(header)?.[1] ?? null
  const from = BAKED_FROM.exec(header)?.[1]
  return { body: text.slice(m[0].length), slug, bakedFrom: from ? Number(from) : null }
}

/** The part of a theme file bake compares with the database copy: a pattern file's markup, else all of it. */
export function fileBody(item: { kind: string }, text: string): string {
  return item.kind === 'pattern' ? readPatternFile(text).body : text
}

/**
 * The hash of a theme file in the form a manifest entry recorded it. A pattern entry without
 * `hashVersion: 2` was recorded over the markup only, and is compared that way until the next
 * bake rewrites it; every other file is hashed whole.
 */
export function themeFileHash(
  item: { kind: string },
  text: string,
  recorded?: { hashVersion?: number }
): string {
  const legacy = item.kind === 'pattern' && recorded !== undefined && recorded.hashVersion !== 2
  return sha256(normalise(legacy ? fileBody(item, text) : text))
}

/**
 * A header value on one line (control characters, null bytes included, become spaces),
 * with nothing that could end the comment or the PHP
 * block. The value comes from the site (a synced pattern's title, which any
 * Author can set), so `*\/`, `?>` and `<?` are removed until none is left:
 * removing them once would turn `**\/\/` back into `*\/` and let the title
 * close the comment and run as PHP.
 */
export function headerValue(value: string): string {
  // eslint-disable-next-line no-control-regex
  let text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ')
  let previous: string
  do {
    previous = text
    text = text.replace(/\*\/|\?>|<\?/g, '')
  } while (text !== previous)
  return text.replace(/\s+/g, ' ').trim()
}

/** The file bake writes for a synced pattern: header, then the markup. */
export function patternFileText(input: {
  id: number
  title: string
  slug: string // namespaced, `<text domain>/<slug>`
  body: string
}): string {
  const title = headerValue(input.title) || input.slug.split('/').pop() || input.slug
  const body = input.body.endsWith('\n') ? input.body : `${input.body}\n`
  return (
    '<?php\n/**\n' +
    ` * Title: ${title}\n` +
    ` * Slug: ${input.slug}\n` +
    ` * Baked from: wp_block ${input.id}\n` +
    ' */\n?>\n' +
    body
  )
}

/** True when synced pattern markup holds a PHP open tag, which a pattern file would run. */
export function hasPhpTag(content: string): boolean {
  return content.includes('<?')
}

/**
 * The namespace of the theme's pattern slugs: the `Text Domain` in style.css, else the theme slug.
 * Theme review expects pattern slugs in the text domain's namespace.
 */
export async function patternNamespace(themeDir: string, themeSlug: string): Promise<string> {
  const file = path.join(themeDir, 'style.css')
  if (await fs.pathExists(file)) {
    const head = (await fs.readFile(file, 'utf8')).slice(0, 8192)
    const domain = /^[ \t/*#@]*Text Domain:\s*([A-Za-z0-9_-]+)/im.exec(head)?.[1]
    if (domain) return domain
  }
  return themeSlug
}

/** The `Slug:` of every `patterns/*.php` file, keyed by its theme-relative path. */
export async function themePatternSlugs(themeDir: string): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const dir = path.join(themeDir, 'patterns')
  if (!(await fs.pathExists(dir))) return out
  for (const name of (await fs.readdir(dir)).sort()) {
    if (!name.endsWith('.php')) continue
    const file = path.join(dir, name)
    if (!(await fs.stat(file)).isFile()) continue
    // Any header comment, as WordPress and theme review read it (a licence block may come first).
    const head = (await fs.readFile(file, 'utf8')).slice(0, 8192)
    const slug = /^\s*\*?\s*Slug:\s*(\S+)/im.exec(head)?.[1]
    if (slug) out.set(`patterns/${name}`, slug)
  }
  return out
}
