import type { WPBlock } from '@stratawp/headless'
import type { ReactNode } from 'react'

/**
 * Renders the `blocks` REST field from the StrataWP Headless component.
 *
 * Map a block name to your own component in `components` below to render it
 * natively (with the editor's attributes). Every other block falls back to the
 * HTML WordPress rendered for it, so a page always shows complete content.
 */
type BlockComponent = (props: { block: WPBlock; children: ReactNode }) => ReactNode

const components: Record<string, BlockComponent> = {
  // Example: render core/separator natively instead of using its HTML.
  'core/separator': () => <hr className="separator" />,
  // 'my-theme/hero': ({ block }) => <Hero {...(block.attributes as HeroAttributes)} />,
}

export function BlockRenderer({ blocks }: { blocks: WPBlock[] }) {
  return (
    <>
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
    </>
  )
}

function Block({ block }: { block: WPBlock }) {
  const Component = components[block.name]
  if (Component) {
    return <Component block={block}>{<BlockRenderer blocks={block.innerBlocks} />}</Component>
  }
  if (!block.rendered.trim()) return null
  // The HTML comes from your own WordPress site's block render, the same markup the theme prints.
  return <div className="wp-block-html" dangerouslySetInnerHTML={{ __html: block.rendered }} />
}
