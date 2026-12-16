<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Filters;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\Accessibility;

final class AccessibilityTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	public function test_slug(): void {
		$this->assertSame( 'accessibility', ( new Accessibility() )->get_slug() );
	}

	public function test_initialize_registers_hooks(): void {
		$component = new Accessibility();

		Actions\expectAdded( 'wp_print_footer_scripts' )->once()->with( array( $component, 'print_skip_link_focus_fix' ) );
		Actions\expectAdded( 'wp_head' )->once()->with( array( $component, 'print_screen_reader_styles' ), 5 );
		Filters\expectAdded( 'nav_menu_link_attributes' )->once()->with( array( $component, 'add_nav_aria_current' ), 10, 2 );
		Filters\expectAdded( 'page_menu_link_attributes' )->once()->with( array( $component, 'add_nav_aria_current' ), 10, 2 );

		$component->initialize();
		$this->addToAssertionCount( 1 );
	}

	public function test_skip_link_focus_fix_prints_inline_script(): void {
		ob_start();
		( new Accessibility() )->print_skip_link_focus_fix();
		$out = (string) ob_get_clean();

		$this->assertStringContainsString( '<script>', $out );
		$this->assertStringContainsString( 'hashchange', $out );
		$this->assertStringContainsString( '.focus()', $out );
	}

	public function test_aria_current_added_to_current_menu_item(): void {
		$item = new \WP_Post( array( 'classes' => array( 'menu-item', 'current-menu-item' ) ) );

		$atts = ( new Accessibility() )->add_nav_aria_current( array( 'href' => '/about/' ), $item );

		$this->assertSame(
			array(
				'href'         => '/about/',
				'aria-current' => 'page',
			),
			$atts
		);
	}

	public function test_aria_current_not_added_to_other_menu_items(): void {
		$item = new \WP_Post( array( 'classes' => array( 'menu-item', 'current-menu-ancestor' ) ) );

		$atts = ( new Accessibility() )->add_nav_aria_current( array( 'href' => '/blog/' ), $item );

		$this->assertSame( array( 'href' => '/blog/' ), $atts );
	}

	public function test_aria_current_not_added_when_item_has_no_classes(): void {
		$atts = ( new Accessibility() )->add_nav_aria_current( array( 'href' => '/' ), new \WP_Post( array( 'classes' => '' ) ) );

		$this->assertArrayNotHasKey( 'aria-current', $atts );
	}

	public function test_screen_reader_styles_printed(): void {
		ob_start();
		( new Accessibility() )->print_screen_reader_styles();
		$out = (string) ob_get_clean();

		$this->assertStringContainsString( '<style>', $out );
		$this->assertStringContainsString( '.screen-reader-text{', $out );
		$this->assertStringContainsString( '.screen-reader-text:focus{', $out );
	}
}
