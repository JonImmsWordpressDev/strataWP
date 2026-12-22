import { registerBlockType, type BlockConfiguration } from '@wordpress/blocks'
import { InspectorControls, useBlockProps } from '@wordpress/block-editor'
import { PanelBody, Placeholder, RangeControl, ToggleControl } from '@wordpress/components'
import { __ } from '@wordpress/i18n'
import ServerSideRender from '@wordpress/server-side-render'
import metadata from './block.json'

interface Attributes {
  columns: number
  limit: number
  showCount: boolean
  showEmpty: boolean
}

/** Shown in the editor when render.php returns no markup. */
function EmptyResponsePlaceholder() {
  return (
    <Placeholder
      icon="category"
      label={__('Product Categories', 'strata-store')}
      instructions={__(
        'No product categories to show yet. Add some under Products > Categories.',
        'strata-store'
      )}
    />
  )
}

registerBlockType(metadata as BlockConfiguration<Attributes>, {
  edit: ({
    attributes,
    setAttributes,
  }: {
    attributes: Attributes
    setAttributes: (attrs: Partial<Attributes>) => void
  }) => {
    const blockProps = useBlockProps({
      className: 'product-categories-editor',
    })

    return (
      <>
        <InspectorControls>
          <PanelBody title={__('Category Settings', 'strata-store')}>
            <RangeControl
              label={__('Columns', 'strata-store')}
              value={attributes.columns}
              onChange={(columns) => setAttributes({ columns })}
              min={2}
              max={6}
            />

            <RangeControl
              label={__('Number of Categories', 'strata-store')}
              value={attributes.limit}
              onChange={(limit) => setAttributes({ limit })}
              min={1}
              max={20}
            />

            <ToggleControl
              label={__('Show Product Count', 'strata-store')}
              checked={attributes.showCount}
              onChange={(showCount) => setAttributes({ showCount })}
            />

            <ToggleControl
              label={__('Show Empty Categories', 'strata-store')}
              checked={attributes.showEmpty}
              onChange={(showEmpty) => setAttributes({ showEmpty })}
            />
          </PanelBody>
        </InspectorControls>

        <div {...blockProps}>
          <ServerSideRender
            block="strata-store/product-categories"
            attributes={attributes}
            EmptyResponsePlaceholder={EmptyResponsePlaceholder}
          />
        </div>
      </>
    )
  },

  save: () => null,
})
