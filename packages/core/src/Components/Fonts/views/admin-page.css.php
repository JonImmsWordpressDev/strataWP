<?php
/**
 * Styles for the StrataWP Typography settings page
 *
 * Returned as a string and added inline by AdminPage::enqueue_admin_styles().
 *
 * @package StrataWP
 */

return <<<'CSS'
.stratawp-font-preview {
	margin-top: 20px;
	padding: 20px;
	background: #f0f0f1;
	border-radius: 4px;
}
.stratawp-font-preview h3 {
	margin-top: 0;
	margin-bottom: 15px;
}
.font-preview-heading {
	font-size: 28px;
	font-weight: 700;
	margin-bottom: 15px;
	padding: 15px;
	background: white;
	border-radius: 4px;
}
.font-preview-body {
	font-size: 16px;
	padding: 15px;
	background: white;
	border-radius: 4px;
}
.select2-container {
	max-width: 500px;
}
.select2-container--default .select2-selection--single {
	height: 38px;
	padding: 4px;
}
.select2-container--default .select2-selection--single .select2-selection__rendered {
	line-height: 30px;
}
.stratawp-font-loading {
	display: inline-block;
	margin-left: 10px;
	color: #666;
}
CSS;
