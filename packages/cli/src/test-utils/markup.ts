/**
 * True when a `wp:site-logo` comment precedes `wp:site-title` inside the
 * same flex `wp:group`, with no other group opened or closed between them.
 */
export function hasLogoBesideTitle(markup: string): boolean {
  const logo = markup.indexOf('<!-- wp:site-logo')
  const title = markup.indexOf('<!-- wp:site-title')
  if (logo === -1 || title === -1 || logo > title) return false
  const open = markup.lastIndexOf('<!-- wp:group', logo)
  if (open === -1) return false
  const between = markup.slice(open, title)
  if (!/^<!-- wp:group \{[^\n]*"type":"flex"/.test(between)) return false
  return (between.match(/<!-- \/?wp:group/g) ?? []).length === 1
}
