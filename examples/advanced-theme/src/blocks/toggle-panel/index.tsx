import { registerBlockType, type BlockConfiguration } from '@wordpress/blocks'
import metadata from './block.json'
import Edit from './edit'
import type { TogglePanelAttributes } from './block-attributes'

registerBlockType(metadata as BlockConfiguration<TogglePanelAttributes>, {
  edit: Edit,
  save: () => null, // Dynamic block, rendered by render.php
})
