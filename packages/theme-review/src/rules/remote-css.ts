/** Stylesheet extensions THEME-011 reads. */
export const STYLESHEET = /\.(?:css|scss|sass|less)$/i

/** Extensions where `//` starts a line comment. */
const LINE_COMMENTS = /\.(?:scss|sass|less)$/i

const REMOTE = String.raw`(?:https?:)?\/\/[^"')\s;]+`

export interface RemoteCssAsset {
  kind: 'import' | 'url'
  url: string
  /** Offset in the source, for the line number. */
  index: number
}

/** Replaces every character but newlines with a space, so offsets and lines stay put. */
const blank = (text: string): string => text.replace(/[^\n]/g, ' ')

/**
 * Blanks comments. A `//` comment only counts at the start of a line or after
 * whitespace, `;`, `{` or `}`, which leaves `url(//host/a.png)` and `https://` alone.
 */
function withoutComments(source: string, lineComments: boolean): string {
  const noBlocks = source.replace(/\/\*[\s\S]*?\*\//g, blank)
  if (!lineComments) return noBlocks
  return noBlocks.replace(/(^|[\s;{}])\/\/[^\n]*/gm, (match, before: string) => {
    return before + blank(match.slice(before.length))
  })
}

/**
 * Finds assets a stylesheet loads from another host: `@import` of a remote
 * sheet, and remote `url()` values (fonts, images). `@namespace` URLs are
 * identifiers, not requests, and are skipped.
 */
export function remoteCssAssets(file: string, source: string): RemoteCssAsset[] {
  const css = withoutComments(source, LINE_COMMENTS.test(file))
  const found: RemoteCssAsset[] = []

  for (const match of css.matchAll(new RegExp(String.raw`url\(\s*["']?(${REMOTE})`, 'gi'))) {
    const index = match.index ?? 0
    const start = Math.max(css.lastIndexOf(';', index), css.lastIndexOf('}', index)) + 1
    const statement = css.slice(start, index)
    if (/@namespace\b/i.test(statement)) continue
    found.push({
      kind: /@import\s+$/i.test(statement) ? 'import' : 'url',
      url: match[1] as string,
      index,
    })
  }

  for (const match of css.matchAll(new RegExp(String.raw`@import\s+["'](${REMOTE})`, 'gi'))) {
    found.push({ kind: 'import', url: match[1] as string, index: match.index ?? 0 })
  }

  return found.sort((a, b) => a.index - b.index)
}
