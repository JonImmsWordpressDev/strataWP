<?php
/**
 * WooCommerce Integration Component
 *
 * Handles WooCommerce-specific functionality and customizations.
 *
 * @package StrataStore
 */

namespace StrataStore\Components;

use StrataWP\ComponentInterface;

/**
 * WooCommerce Integration Manager
 */
class WooCommerceIntegration implements ComponentInterface {
	/**
	 * {@inheritdoc}
	 */
	public function get_slug(): string {
		return 'woocommerce-integration';
	}

	/**
	 * {@inheritdoc}
	 */
	public function initialize(): void {
		// Theme support hooks
		add_action( 'after_setup_theme', array( $this, 'add_woocommerce_support' ) );

		// Customization hooks
		add_filter( 'woocommerce_product_thumbnails_columns', array( $this, 'thumbnail_columns' ) );

		// Product loop: the archive template's product collection inherits the main shop query, which runs these filters
		add_filter( 'loop_shop_columns', array( $this, 'loop_columns' ) );
		add_filter( 'loop_shop_per_page', array( $this, 'products_per_page' ) );
	}

	/**
	 * Add WooCommerce theme support
	 */
	public function add_woocommerce_support(): void {
		add_theme_support(
			'woocommerce',
			array(
				'thumbnail_image_width' => 600,
				'single_image_width'    => 800,
				'product_grid'          => array(
					'default_rows'    => 4,
					'min_rows'        => 2,
					'max_rows'        => 8,
					'default_columns' => 3,
					'min_columns'     => 2,
					'max_columns'     => 5,
				),
			)
		);

		// Product gallery features
		add_theme_support( 'wc-product-gallery-zoom' );
		add_theme_support( 'wc-product-gallery-lightbox' );
		add_theme_support( 'wc-product-gallery-slider' );
	}

	/**
	 * Set thumbnail columns
	 *
	 * @return int Number of columns.
	 */
	public function thumbnail_columns(): int {
		return 4;
	}

	/**
	 * Set product loop columns
	 *
	 * @return int Number of columns.
	 */
	public function loop_columns(): int {
		return 3;
	}

	/**
	 * Set products per page
	 *
	 * @return int Products per page.
	 */
	public function products_per_page(): int {
		return 12;
	}

	/**
	 * Get product count by category
	 *
	 * @param string $category_slug Category slug.
	 * @return int Product count.
	 */
	public static function get_category_product_count( string $category_slug ): int {
		$term = get_term_by( 'slug', $category_slug, 'product_cat' );
		return $term ? $term->count : 0;
	}

	/**
	 * Check if product is on sale
	 *
	 * @param int $product_id Product ID.
	 * @return bool Whether product is on sale.
	 */
	public static function is_on_sale( int $product_id ): bool {
		$product = wc_get_product( $product_id );
		return $product ? $product->is_on_sale() : false;
	}

	/**
	 * Get featured products
	 *
	 * @param int $limit Number of products to get.
	 * @return array Product IDs.
	 */
	public static function get_featured_products( int $limit = 8 ): array {
		$args = array(
			'post_type'      => 'product',
			'posts_per_page' => $limit,
			'tax_query'      => array(
				array(
					'taxonomy' => 'product_visibility',
					'field'    => 'name',
					'terms'    => 'featured',
				),
			),
		);

		$query = new \WP_Query( $args );
		return wp_list_pluck( $query->posts, 'ID' );
	}
}
