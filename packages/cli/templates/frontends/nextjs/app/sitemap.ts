import type { MetadataRoute } from 'next'
import { getAllPages, getAllPosts } from '@stratawp/headless/next'
import { publicClient, relativePath, siteUrl } from '@/lib/wordpress'

export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const client = publicClient()
  const [posts, pages] = await Promise.all([getAllPosts(client), getAllPages(client)])
  const base = siteUrl()
  return [
    { url: `${base}/`, changeFrequency: 'daily' },
    ...[...pages, ...posts].map((item) => ({
      url: `${base}${relativePath(item.link)}`,
      lastModified: item.modified,
    })),
  ]
}
