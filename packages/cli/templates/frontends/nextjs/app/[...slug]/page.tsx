import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import { notFound } from 'next/navigation'
import { extractExcerpt } from '@stratawp/headless'
import { Content } from '@/components/Content'
import { getEntryByPath, getPreviewEntry, siteUrl, type Entry } from '@/lib/wordpress'

export const revalidate = 300

// Pages are rendered on first visit, then cached and revalidated like the home page.
export async function generateStaticParams() {
  return []
}

type Props = {
  params: Promise<{ slug: string[] }>
  searchParams: Promise<{ preview_id?: string; preview_type?: string }>
}

async function loadEntry({ params, searchParams }: Props): Promise<Entry | null> {
  const { slug } = await params
  const { isEnabled } = await draftMode()
  if (isEnabled) {
    const { preview_id, preview_type } = await searchParams
    const id = Number(preview_id)
    if (Number.isInteger(id) && id > 0) {
      const draft = await getPreviewEntry(preview_type ?? 'post', id)
      if (draft) return draft
    }
  }
  return getEntryByPath(slug)
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const entry = await loadEntry(props)
  if (!entry) return {}
  const { slug } = await props.params
  const title = extractExcerpt(entry.item.title.rendered, 70)
  const description = extractExcerpt(
    entry.item.excerpt?.rendered ?? entry.item.content.rendered,
    160
  )
  const canonical = `${siteUrl()}/${slug.join('/')}`
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: entry.kind === 'post' ? 'article' : 'website',
    },
  }
}

export default async function EntryPage(props: Props) {
  const entry = await loadEntry(props)
  if (!entry) notFound()
  return <Content entry={entry} />
}
