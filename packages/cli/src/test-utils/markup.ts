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

/** Blocks that loop over posts or products; titles inside them stay unlocked. */
const LOOP_BLOCKS = new Set(['query', 'core/query', 'woocommerce/product-collection'])

const LOCKED = new Set([
  'template-part:header',
  'template-part:footer',
  'post-title',
  'post-content',
])

/**
 * The template blocks that must carry `lock: { move: true, remove: true }`
 * but do not: header and footer template parts, and the post title and
 * content outside a `wp:query` loop. Each entry names the offending comment.
 */
export function unlockedTemplateBlocks(markup: string): string[] {
  const missing: string[] = []
  let queryDepth = 0
  for (const match of markup.matchAll(
    /<!-- (\/)?wp:([a-z/-]+)(?: (\{.*?\}))?( \/)?(?: -->|-->)/g
  )) {
    const [comment, closing, name, json, selfClosing] = match
    if (LOOP_BLOCKS.has(name)) {
      if (closing) queryDepth -= 1
      else if (!selfClosing) queryDepth += 1
      continue
    }
    if (closing || queryDepth > 0) continue
    const attrs = json ? (JSON.parse(json) as Record<string, unknown>) : {}
    const key = name === 'template-part' ? `template-part:${String(attrs.slug)}` : name
    if (!LOCKED.has(key)) continue
    const lock = attrs.lock as { move?: boolean; remove?: boolean } | undefined
    if (lock?.move !== true || lock?.remove !== true) missing.push(comment)
  }
  return missing
}

/** The attributes of the first block comment in some markup. */
export function firstBlockAttributes(markup: string): Record<string, unknown> {
  const match = /<!-- wp:[a-z/-]+ (\{.*?\}) \/?-->/.exec(markup)
  return match ? (JSON.parse(match[1]) as Record<string, unknown>) : {}
}
