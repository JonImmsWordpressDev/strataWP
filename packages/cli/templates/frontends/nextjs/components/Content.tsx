import { getBlocks } from '@stratawp/headless'
import type { Entry } from '@/lib/wordpress'
import { BlockRenderer } from './BlockRenderer'

/** Title plus body: block components when the Headless component is on, rendered HTML otherwise. */
export function Content({ entry }: { entry: Entry }) {
  const { item } = entry
  const blocks = getBlocks(item)
  return (
    <article className="entry">
      <h1 dangerouslySetInnerHTML={{ __html: item.title.rendered }} />
      {entry.kind === 'post' && (
        <p className="entry-date">
          <time dateTime={entry.item.date}>
            {new Date(entry.item.date).toLocaleDateString('en', { dateStyle: 'long' })}
          </time>
        </p>
      )}
      {blocks.length > 0 ? (
        <BlockRenderer blocks={blocks} />
      ) : (
        <div dangerouslySetInnerHTML={{ __html: item.content.rendered }} />
      )}
    </article>
  )
}
