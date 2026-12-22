import { registerBlockType, type BlockConfiguration } from '@wordpress/blocks'
import { InspectorControls, useBlockProps } from '@wordpress/block-editor'
import { PanelBody, Placeholder, RangeControl, ToggleControl } from '@wordpress/components'
import { __ } from '@wordpress/i18n'
import ServerSideRender from '@wordpress/server-side-render'
import metadata from './block.json'

interface Attributes {
  columns: number
  postsPerPage: number
  department: string
  showBio: boolean
}

/** Shown in the editor when render.php returns no markup. */
function EmptyResponsePlaceholder() {
  return (
    <Placeholder
      icon="groups"
      label={__('Team Members', 'strata-advanced')}
      instructions={__('No team members yet. Add some under Team.', 'strata-advanced')}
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
      className: 'team-members-editor',
    })

    return (
      <>
        <InspectorControls>
          <PanelBody title={__('Team Settings', 'strata-advanced')}>
            <RangeControl
              label={__('Columns', 'strata-advanced')}
              value={attributes.columns}
              onChange={(columns) => setAttributes({ columns })}
              min={1}
              max={5}
            />

            <RangeControl
              label={__('Number of Members', 'strata-advanced')}
              value={attributes.postsPerPage}
              onChange={(postsPerPage) => setAttributes({ postsPerPage })}
              min={-1}
              max={20}
              help={__('-1 displays all members', 'strata-advanced')}
            />

            <ToggleControl
              label={__('Show Bio', 'strata-advanced')}
              checked={attributes.showBio}
              onChange={(showBio) => setAttributes({ showBio })}
            />
          </PanelBody>
        </InspectorControls>

        <div {...blockProps}>
          <ServerSideRender
            block="strata-advanced/team-members"
            attributes={attributes}
            EmptyResponsePlaceholder={EmptyResponsePlaceholder}
          />
        </div>
      </>
    )
  },

  save: () => null,
})
