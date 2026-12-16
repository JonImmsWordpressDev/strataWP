<?php
/**
 * Script for the StrataWP Typography settings page
 *
 * Returned as a string and added inline by AdminPage::enqueue_admin_styles().
 * It reads `window.stratawpTypography` (pairings and the Google API mode),
 * printed before it.
 *
 * @package StrataWP
 */

return <<<'JS'
( function ( settings ) {
	jQuery(document).ready(function($) {
		// Toggle sections based on font loading mode
		$('input[name="stratawp_font_loading_mode"]').on('change', function() {
			var mode = $(this).val();
			if (mode === settings.googleApiMode) {
				$('#font-selection-section').show();
				// Also show the appropriate sub-section
				var fontMode = $('input[name="stratawp_font_mode"]:checked').val();
				if (fontMode === 'pairing') {
					$('#pairing-section').show();
					$('#custom-section').hide();
				} else {
					$('#pairing-section').hide();
					$('#custom-section').show();
				}
			} else {
				$('#font-selection-section').hide();
				$('#pairing-section').hide();
				$('#custom-section').hide();
			}
		});

		// Toggle sections based on font mode
		$('input[name="stratawp_font_mode"]').on('change', function() {
			if ($(this).val() === 'pairing') {
				$('#pairing-section').show();
				$('#custom-section').hide();
			} else {
				$('#pairing-section').hide();
				$('#custom-section').show();
			}
		});

		// Update custom font preview
		$('#stratawp_custom_heading_font, #stratawp_custom_body_font').on('change', function() {
			var headingFont = $('#stratawp_custom_heading_font').val();
			var bodyFont = $('#stratawp_custom_body_font').val();

			$('#custom-preview .font-preview-heading')
				.css('font-family', "'" + headingFont + "'")
				.text(headingFont + ' (Headings)');

			$('#custom-preview .font-preview-body')
				.css('font-family', "'" + bodyFont + "'")
				.text(bodyFont + ' (Body Text)');
		});
	});

	jQuery(document).ready(function($) {
		var fontPairings = settings.pairings;

		// Filter each long font list by name. The selected font always stays
		// in the list, so filtering never changes the saved value.
		$(".stratawp-font-filter").each(function() {
			var input = this;
			var select = document.getElementById(input.getAttribute("aria-controls"));
			if (!select) {
				return;
			}
			var options = Array.prototype.slice.call(select.options);
			input.hidden = false;
			input.addEventListener("input", function() {
				var term = input.value.trim().toLowerCase();
				var current = select.value;
				var matches = document.createDocumentFragment();
				options.forEach(function(option) {
					if (!term || option.value === current || option.text.toLowerCase().indexOf(term) !== -1) {
						matches.appendChild(option);
					}
				});
				select.textContent = "";
				select.appendChild(matches);
				select.value = current;
			});
		});

		// Pairing preview
		$("#stratawp_font_pairing").on("change", function() {
			var selectedPairing = $(this).val();
			var pairing = fontPairings[selectedPairing];

			if (pairing) {
				$(".font-preview-heading")
					.css("font-family", "'" + pairing.heading.family + "', " + pairing.heading.category)
					.text(pairing.heading.family + " (Headings)");

				$(".font-preview-body")
					.css("font-family", "'" + pairing.body.family + "', " + pairing.body.category)
					.text(pairing.body.family + " (Body Text)");
			}
		});

		// Custom font preview with dynamic loading
		function updateCustomPreview() {
			var headingFont = $("#stratawp_custom_heading_font").val();
			var bodyFont = $("#stratawp_custom_body_font").val();

			// Show loading indicator
			$("#custom-preview").append("<span class=\"stratawp-font-loading\">Loading fonts...</span>");

			// Load fonts dynamically
			var fontsToLoad = [];
			if (headingFont) fontsToLoad.push(headingFont + ":wght@400;600;700");
			if (bodyFont && bodyFont !== headingFont) fontsToLoad.push(bodyFont + ":wght@300;400;600");

			if (fontsToLoad.length > 0) {
				var fontUrl = "https://fonts.googleapis.com/css2?family=" +
							  fontsToLoad.map(encodeURIComponent).join("&family=") +
							  "&display=swap";

				// Load font stylesheet
				$("<link>")
					.attr("rel", "stylesheet")
					.attr("href", fontUrl)
					.appendTo("head")
					.on("load", function() {
						// Update preview
						$("#custom-preview .font-preview-heading")
							.css("font-family", "'" + headingFont + "'")
							.text(headingFont + " (Headings)");

						$("#custom-preview .font-preview-body")
							.css("font-family", "'" + bodyFont + "'")
							.text(bodyFont + " (Body Text)");

						// Remove loading indicator
						$(".stratawp-font-loading").remove();
					});
			}
		}

		$("#stratawp_custom_heading_font, #stratawp_custom_body_font").on("change", updateCustomPreview);
	});
} )( window.stratawpTypography );
JS;
