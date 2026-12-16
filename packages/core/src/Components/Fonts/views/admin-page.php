<?php
/**
 * StrataWP Typography settings page
 *
 * Included by AdminPage::render_admin_page(), which sets the variables below.
 *
 * @package StrataWP
 *
 * @var string                                      $font_loading_mode
 * @var string                                      $font_mode
 * @var string                                      $current_pairing
 * @var string                                      $custom_heading_font
 * @var array<int, int|string>                      $custom_heading_weights
 * @var string                                      $custom_body_font
 * @var array<int, int|string>                      $custom_body_weights
 * @var mixed                                       $base_font_size
 * @var string                                      $line_height
 * @var array<string, string>                       $available_fonts
 * @var array<int, string>                          $available_weights
 * @var array<string, array<string, mixed>>         $font_pairings
 */

use StrataWP\Components\Fonts;

?>
<div class="wrap">
	<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
	<p class="description"><?php esc_html_e( 'Configure typography settings for your theme.', 'stratawp' ); ?></p>

	<form method="post" action="options.php">
		<?php
		settings_fields( 'stratawp_typography' );
		do_settings_sections( 'stratawp_typography' );
		?>

		<!-- Font Loading Mode -->
		<h2><?php esc_html_e( 'Font Loading', 'stratawp' ); ?></h2>
		<table class="form-table" role="presentation">
			<tr>
				<th scope="row">
					<?php esc_html_e( 'Font Loading Mode', 'stratawp' ); ?>
				</th>
				<td>
					<fieldset>
						<label>
							<input type="radio" name="stratawp_font_loading_mode" value="<?php echo esc_attr( Fonts::MODE_GOOGLE_API ); ?>" <?php checked( $font_loading_mode, Fonts::MODE_GOOGLE_API ); ?>>
							<strong><?php esc_html_e( 'Google Fonts API', 'stratawp' ); ?></strong>
							<span class="description" style="display: block; margin-left: 25px;">
								<?php esc_html_e( 'Load fonts from Google Fonts API (easy setup, external requests)', 'stratawp' ); ?>
							</span>
						</label>
						<br><br>
						<label>
							<input type="radio" name="stratawp_font_loading_mode" value="<?php echo esc_attr( Fonts::MODE_SELF_HOSTED ); ?>" <?php checked( $font_loading_mode, Fonts::MODE_SELF_HOSTED ); ?>>
							<strong><?php esc_html_e( 'Self-Hosted', 'stratawp' ); ?></strong>
							<span class="description" style="display: block; margin-left: 25px;">
								<?php esc_html_e( 'Use fonts bundled with your theme (better performance, use with @fontsource)', 'stratawp' ); ?>
							</span>
						</label>
						<br><br>
						<label>
							<input type="radio" name="stratawp_font_loading_mode" value="<?php echo esc_attr( Fonts::MODE_DISABLED ); ?>" <?php checked( $font_loading_mode, Fonts::MODE_DISABLED ); ?>>
							<strong><?php esc_html_e( 'Disabled', 'stratawp' ); ?></strong>
							<span class="description" style="display: block; margin-left: 25px;">
								<?php esc_html_e( 'No font loading or CSS variables (fully manual font management)', 'stratawp' ); ?>
							</span>
						</label>
					</fieldset>
					<?php if ( $font_loading_mode === Fonts::MODE_SELF_HOSTED ) : ?>
						<div class="notice notice-info inline" style="margin-top: 15px; padding: 10px;">
							<p><strong><?php esc_html_e( 'Self-Hosted Mode Active', 'stratawp' ); ?></strong></p>
							<p><?php esc_html_e( 'CSS variables will still be output. Install fonts via @fontsource in your theme:', 'stratawp' ); ?></p>
							<code style="display: block; background: #f0f0f1; padding: 10px; margin-top: 5px;">
								pnpm add @fontsource/[font-name]<br>
								// Then import in your SCSS/JS
							</code>
						</div>
					<?php endif; ?>
				</td>
			</tr>
		</table>

		<!-- Font Selection (hidden in self-hosted/disabled modes) -->
		<div id="font-selection-section" style="display: <?php echo $font_loading_mode === Fonts::MODE_GOOGLE_API ? 'block' : 'none'; ?>;">
			<h2><?php esc_html_e( 'Font Selection', 'stratawp' ); ?></h2>
			<table class="form-table" role="presentation">
				<!-- Font Mode Selection -->
				<tr>
					<th scope="row">
						<?php esc_html_e( 'Font Selection Mode', 'stratawp' ); ?>
					</th>
					<td>
						<fieldset>
							<label>
								<input type="radio" name="stratawp_font_mode" value="pairing" <?php checked( $font_mode, 'pairing' ); ?>>
								<strong><?php esc_html_e( 'Recommended Pairings', 'stratawp' ); ?></strong>
								<span class="description" style="display: block; margin-left: 25px;">
									<?php esc_html_e( 'Choose from expertly curated font combinations', 'stratawp' ); ?>
								</span>
							</label>
							<br><br>
							<label>
								<input type="radio" name="stratawp_font_mode" value="custom" <?php checked( $font_mode, 'custom' ); ?>>
								<strong><?php esc_html_e( 'Custom Fonts', 'stratawp' ); ?></strong>
								<span class="description" style="display: block; margin-left: 25px;">
									<?php esc_html_e( 'Select any Google Font with custom weights', 'stratawp' ); ?>
								</span>
							</label>
						</fieldset>
					</td>
				</tr>
			</table>
		</div>

		<!-- Recommended Pairings Section -->
		<div id="pairing-section" style="display: <?php echo $font_mode === 'pairing' ? 'block' : 'none'; ?>;">
			<h2><?php esc_html_e( 'Recommended Font Pairings', 'stratawp' ); ?></h2>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row">
						<label for="stratawp_font_pairing"><?php esc_html_e( 'Font Pairing', 'stratawp' ); ?></label>
					</th>
					<td>
						<select name="stratawp_font_pairing" id="stratawp_font_pairing" class="regular-text">
							<?php foreach ( $font_pairings as $key => $pairing ) : ?>
								<option value="<?php echo esc_attr( $key ); ?>" <?php selected( $current_pairing, $key ); ?>>
									<?php echo esc_html( $pairing['name'] . ' — ' . $pairing['description'] ); ?>
								</option>
							<?php endforeach; ?>
						</select>
						<p class="description">
							<?php esc_html_e( 'Select a pre-curated font combination', 'stratawp' ); ?>
						</p>

						<?php if ( isset( $font_pairings[ $current_pairing ] ) ) : ?>
							<div class="stratawp-font-preview">
								<h3><?php esc_html_e( 'Preview', 'stratawp' ); ?></h3>
								<div class="font-preview-heading" style="font-family: <?php echo esc_attr( $font_pairings[ $current_pairing ]['heading']['family'] ); ?>;">
									<?php echo esc_html( $font_pairings[ $current_pairing ]['heading']['family'] ); ?> (Headings)
								</div>
								<div class="font-preview-body" style="font-family: <?php echo esc_attr( $font_pairings[ $current_pairing ]['body']['family'] ); ?>;">
									<?php echo esc_html( $font_pairings[ $current_pairing ]['body']['family'] ); ?> (Body Text)
								</div>
							</div>
						<?php endif; ?>
					</td>
				</tr>
			</table>
		</div>

		<!-- Custom Fonts Section -->
		<div id="custom-section" style="display: <?php echo $font_mode === 'custom' ? 'block' : 'none'; ?>;">
			<h2><?php esc_html_e( 'Custom Font Selection', 'stratawp' ); ?></h2>
			<table class="form-table" role="presentation">
				<!-- Heading Font -->
				<tr>
					<th scope="row">
						<label for="stratawp_custom_heading_font"><?php esc_html_e( 'Heading Font', 'stratawp' ); ?></label>
					</th>
					<td>
						<label for="stratawp_custom_heading_font_filter" class="screen-reader-text"><?php esc_html_e( 'Filter heading fonts', 'stratawp' ); ?></label>
						<input type="search" id="stratawp_custom_heading_font_filter" class="stratawp-font-filter" aria-controls="stratawp_custom_heading_font" placeholder="<?php esc_attr_e( 'Filter fonts', 'stratawp' ); ?>" autocomplete="off" hidden>
						<select name="stratawp_custom_heading_font" id="stratawp_custom_heading_font" class="stratawp-font-select">
							<?php foreach ( $available_fonts as $font => $category ) : ?>
								<option value="<?php echo esc_attr( $font ); ?>" <?php selected( $custom_heading_font, $font ); ?>>
									<?php echo esc_html( $font ); ?> (<?php echo esc_html( $category ); ?>)
								</option>
							<?php endforeach; ?>
						</select>
						<p class="description"><?php esc_html_e( 'Font family for headings (h1-h6)', 'stratawp' ); ?> - <?php echo count( $available_fonts ); ?> fonts available</p>

						<fieldset style="margin-top: 10px;">
							<legend><?php esc_html_e( 'Font Weights:', 'stratawp' ); ?></legend>
							<!-- Hidden field to ensure array is sent even if no boxes checked -->
							<input type="hidden" name="stratawp_custom_heading_weights[]" value="">
							<?php foreach ( $available_weights as $weight => $label ) : ?>
								<label style="display: inline-block; margin-right: 15px;">
									<input type="checkbox" name="stratawp_custom_heading_weights[]" value="<?php echo esc_attr( (string) $weight ); ?>"
											<?php checked( in_array( $weight, $custom_heading_weights ) ); ?>>
									<?php echo esc_html( $weight . ' - ' . $label ); ?>
								</label>
							<?php endforeach; ?>
							<p class="description"><?php esc_html_e( 'Select which font weights to load (affects page performance)', 'stratawp' ); ?></p>
						</fieldset>
					</td>
				</tr>

				<!-- Body Font -->
				<tr>
					<th scope="row">
						<label for="stratawp_custom_body_font"><?php esc_html_e( 'Body Font', 'stratawp' ); ?></label>
					</th>
					<td>
						<label for="stratawp_custom_body_font_filter" class="screen-reader-text"><?php esc_html_e( 'Filter body fonts', 'stratawp' ); ?></label>
						<input type="search" id="stratawp_custom_body_font_filter" class="stratawp-font-filter" aria-controls="stratawp_custom_body_font" placeholder="<?php esc_attr_e( 'Filter fonts', 'stratawp' ); ?>" autocomplete="off" hidden>
						<select name="stratawp_custom_body_font" id="stratawp_custom_body_font" class="stratawp-font-select">
							<?php foreach ( $available_fonts as $font => $category ) : ?>
								<option value="<?php echo esc_attr( $font ); ?>" <?php selected( $custom_body_font, $font ); ?>>
									<?php echo esc_html( $font ); ?> (<?php echo esc_html( $category ); ?>)
								</option>
							<?php endforeach; ?>
						</select>
						<p class="description"><?php esc_html_e( 'Font family for body text and paragraphs', 'stratawp' ); ?> - <?php echo count( $available_fonts ); ?> fonts available</p>

						<fieldset style="margin-top: 10px;">
							<legend><?php esc_html_e( 'Font Weights:', 'stratawp' ); ?></legend>
							<!-- Hidden field to ensure array is sent even if no boxes checked -->
							<input type="hidden" name="stratawp_custom_body_weights[]" value="">
							<?php foreach ( $available_weights as $weight => $label ) : ?>
								<label style="display: inline-block; margin-right: 15px;">
									<input type="checkbox" name="stratawp_custom_body_weights[]" value="<?php echo esc_attr( (string) $weight ); ?>"
											<?php checked( in_array( $weight, $custom_body_weights ) ); ?>>
									<?php echo esc_html( $weight . ' - ' . $label ); ?>
								</label>
							<?php endforeach; ?>
							<p class="description"><?php esc_html_e( 'Select which font weights to load (affects page performance)', 'stratawp' ); ?></p>
						</fieldset>
					</td>
				</tr>

				<!-- Custom Font Preview -->
				<tr>
					<th scope="row"><?php esc_html_e( 'Preview', 'stratawp' ); ?></th>
					<td>
						<div class="stratawp-font-preview" id="custom-preview">
							<div class="font-preview-heading" style="font-family: '<?php echo esc_attr( $custom_heading_font ); ?>';">
								<?php echo esc_html( $custom_heading_font ); ?> (Headings)
							</div>
							<div class="font-preview-body" style="font-family: '<?php echo esc_attr( $custom_body_font ); ?>';">
								<?php echo esc_html( $custom_body_font ); ?> (Body Text)
							</div>
						</div>
					</td>
				</tr>
			</table>
		</div>

		<!-- Common Settings -->
		<h2><?php esc_html_e( 'Typography Settings', 'stratawp' ); ?></h2>
		<table class="form-table" role="presentation">
			<tr>
				<th scope="row">
					<label for="stratawp_base_font_size"><?php esc_html_e( 'Base Font Size (px)', 'stratawp' ); ?></label>
				</th>
				<td>
					<input type="number" name="stratawp_base_font_size" id="stratawp_base_font_size"
							value="<?php echo esc_attr( $base_font_size ); ?>"
							min="12" max="24" step="1" class="small-text">
					<p class="description">
						<?php esc_html_e( 'Base font size for body text (12-24px)', 'stratawp' ); ?>
					</p>
				</td>
			</tr>

			<tr>
				<th scope="row">
					<label for="stratawp_line_height"><?php esc_html_e( 'Line Height', 'stratawp' ); ?></label>
				</th>
				<td>
					<input type="number" name="stratawp_line_height" id="stratawp_line_height"
							value="<?php echo esc_attr( $line_height ); ?>"
							min="1.2" max="2.0" step="0.1" class="small-text">
					<p class="description">
						<?php esc_html_e( 'Line height for body text (1.2-2.0)', 'stratawp' ); ?>
					</p>
				</td>
			</tr>
		</table>

		<?php submit_button( __( 'Save Typography Settings', 'stratawp' ) ); ?>
	</form>
</div>
