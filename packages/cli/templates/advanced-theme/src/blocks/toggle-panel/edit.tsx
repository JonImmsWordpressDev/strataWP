import { useBlockProps, RichText } from '@wordpress/block-editor'
import { __ } from '@wordpress/i18n'

interface TogglePanelAttributes {
  buttonText: string
  content: string
}

interface EditProps {
  attributes: TogglePanelAttributes
  setAttributes: (attrs: Partial<TogglePanelAttributes>) => void
}

// The editor shows the panel open so its text can be edited; view.ts toggles it on the front end.
export default function Edit({ attributes, setAttributes }: EditProps) {
  const blockProps = useBlockProps()

  return (
    <div {...blockProps}>
      <RichText
        tagName="span"
        className="toggle-panel-button"
        value={attributes.buttonText}
        onChange={(buttonText) => setAttributes({ buttonText })}
        allowedFormats={['core/bold', 'core/italic']}
        placeholder={__('Button text...', 'strata-advanced')}
      />
      <RichText
        tagName="p"
        className="toggle-panel-content"
        value={attributes.content}
        onChange={(content) => setAttributes({ content })}
        placeholder={__('Panel text...', 'strata-advanced')}
      />
    </div>
  )
}
