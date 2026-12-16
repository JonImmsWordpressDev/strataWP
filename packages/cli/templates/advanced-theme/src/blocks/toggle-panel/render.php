<?php
/**
 * Toggle Panel Block Render
 *
 * Renders the closed panel on the server; view.ts (a script module) opens and
 * closes it with the Interactivity API.
 *
 * @package StrataAdvanced
 * @var array $attributes Block attributes
 */

$button_text = $attributes['buttonText'] ?? 'Show details';
$content     = $attributes['content'] ?? 'Details go here';
$panel_id    = wp_unique_id( 'strata-toggle-panel-' );

$wrapper_attributes = get_block_wrapper_attributes(
	array(
		'data-wp-interactive' => 'strata-advanced/toggle-panel',
	)
);
?>

<div <?php echo $wrapper_attributes; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?> <?php echo wp_interactivity_data_wp_context( array( 'isOpen' => false ) ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>>
	<button
		type="button"
		class="toggle-panel-button"
		aria-expanded="false"
		aria-controls="<?php echo esc_attr( $panel_id ); ?>"
		data-wp-on--click="actions.toggle"
		data-wp-bind--aria-expanded="context.isOpen"
	>
		<?php echo wp_kses_post( $button_text ); ?>
	</button>
	<div
		id="<?php echo esc_attr( $panel_id ); ?>"
		class="toggle-panel-content"
		hidden
		data-wp-bind--hidden="!context.isOpen"
	>
		<?php echo wp_kses_post( $content ); ?>
	</div>
</div>
