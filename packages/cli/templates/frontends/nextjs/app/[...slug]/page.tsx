import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { extractExcerpt } from '@stratawp/headless'
import { getPreviewState, isPreviewTarget } from '@stratawp/headless/next'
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
  // Draft mode only ever loads the one entry the signed preview token was
  // issued for. Any other preview_id gets the published version (or a 404).
  const preview = await getPreviewState(process.env.STRATAWP_HEADLESS_SECRET ?? '')
  if (preview.enabled && !preview.claims) {
    // The token expired (or is gone): end the preview instead of leaving draft mode on.
    redirect(`/api/draft/exit?path=${encodeURIComponent(`/${slug.join('/')}`)}`)
  }
  if (preview.claims) {
    const { preview_id, preview_type } = await searchParams
    if (isPreviewTarget(preview.claims, preview_id, preview_type)) {
      const draft = await getPreviewEntry(preview.claims.type, preview.claims.id)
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
