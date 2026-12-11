/**
 * The site-relative path of a WordPress link, without WordPress's trailing
 * slash (Next.js serves `/about`, and `/about/` redirects there).
 */
export function relativePath(link: string): string {
  try {
    const path = new URL(link).pathname.replace(/\/+$/, '')
    return path || '/'
  } catch {
    return '/'
  }
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

/** Compare paths without percent-encoding, so `/caf%c3%a9` (as WordPress links it) matches `/café`. */
function normalize(path: string): string {
  return path.split('/').map(decode).join('/')
}

/**
 * Pick the item whose permalink is exactly the requested path. WordPress page
 * slugs are unique only among siblings, so `/about-us/team` and
 * `/services/team` share the slug `team`, and a path that only ends in the
 * right slug (`/no-such-parent/team`) must not match at all.
 */
export function matchByPath<T extends { link: string }>(
  items: readonly T[],
  segments: readonly string[]
): T | null {
  const wanted = normalize('/' + segments.join('/'))
  return items.find((item) => normalize(relativePath(item.link)) === wanted) ?? null
}
