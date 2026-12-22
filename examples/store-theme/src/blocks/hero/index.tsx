import { registerBlockType, type BlockConfiguration } from '@wordpress/blocks'
import metadata from './block.json'
import Edit from './edit'
import type { HeroAttributes } from './block-attributes'

registerBlockType(metadata as BlockConfiguration<HeroAttributes>, {
  edit: Edit,
  save: () => null, // Dynamic block, rendered by render.php
})
