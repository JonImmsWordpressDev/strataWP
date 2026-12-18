import 'server-only'
import { WordPressClient, type WPPage, type WPPost } from '@stratawp/headless'
import { matchByPath } from './paths'

export { relativePath } from './paths'

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing ${name}: copy .env.example to .env.local and fill it in`)
  return value
}

export const wordpressUrl = () => requireEnv('WORDPRESS_URL').replace(/\/$/, '')
export const siteUrl = () => (process.env.SITE_URL || 'http://localhost:3001').replace(/\/$/, '')
export const headlessSecret = () => requireEnv('STRATAWP_HEADLESS_SECRET')

/** Public content: no credentials, so it is safe to cache. */
export function publicClient(): WordPressClient {
  return new WordPressClient({ baseUrl: wordpressUrl() })
}

/**
 * Drafts need an application password. This client must only run on the
 * server: never import it from a 'use client' component.
 */
export function previewClient(): WordPressClient | null {
  const username = process.env.WORDPRESS_PREVIEW_USER
  const password = process.env.WORDPRESS_PREVIEW_APP_PASSWORD
  if (!username || !password) return null
  return new WordPressClient({
    baseUrl: wordpressUrl(),
    auth: { type: 'application-password', username, password },
  })
}

export type Entry = { kind: 'post'; item: WPPost } | { kind: 'page'; item: WPPage }

/**
 * Find the published page or post behind a path such as `/about/team/` or
 * `/2026/12/hello-world/`. The last segment is the slug, but page slugs are
 * unique only among siblings, so the entry's own permalink must match the
 * whole path. Pages win over posts like they do in WordPress.
 */
export async function getEntryByPath(segments: string[]): Promise<Entry | null> {
  const slug = segments[segments.length - 1]
  if (!slug) return null
  const client = publicClient()
  const pages = await client.getPages({ slug })
  const page = matchByPath(pages.data, segments)
  if (page) return { kind: 'page', item: page }
  const posts = await client.getPosts({ slug })
  const post = matchByPath(posts.data, segments)
  return post ? { kind: 'post', item: post } : null
}

/**
 * Load the draft a preview link points at, by id (drafts may not have a slug
 * yet). Only call it with the id and type from a verified preview token
 * (`getPreviewState()`): this client can read every draft and private post.
 */
export async function getPreviewEntry(type: string, id: number): Promise<Entry | null> {
  const client = previewClient()
  if (!client) return null
  try {
    if (type === 'page') return { kind: 'page', item: await client.getPage(id) }
    return { kind: 'post', item: await client.getPost(id) }
  } catch {
    return null
  }
}
