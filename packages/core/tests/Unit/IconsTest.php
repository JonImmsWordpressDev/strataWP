<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\Icons;

final class IconsTest extends TestCase {

	private string $dir;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		$this->dir = sys_get_temp_dir() . '/stratawp-icons-' . uniqid();
		mkdir( $this->dir, 0777, true );
		Functions\when( 'get_template_directory' )->justReturn( $this->dir );
		Functions\when( 'get_template_directory_uri' )->justReturn( 'https://example.test/wp-content/themes/strata' );
	}

	protected function tearDown(): void {
		$this->remove( $this->dir );
		Monkey\tearDown();
		parent::tearDown();
	}

	private function remove( string $path ): void {
		if ( is_dir( $path ) ) {
			foreach ( array_diff( (array) scandir( $path ), array( '.', '..' ) ) as $entry ) {
				$this->remove( $path . '/' . $entry );
			}
			rmdir( $path );
		} elseif ( file_exists( $path ) ) {
			unlink( $path );
		}
	}

	private function with_css( string $relative ): void {
		$file = $this->dir . '/' . $relative;
		mkdir( dirname( $file ), 0777, true );
		file_put_contents( $file, '.flaticon-star:before{content:"\f101"}' );
	}

	public function test_slug(): void {
		$this->assertSame( 'icons', ( new Icons() )->get_slug() );
	}

	public function test_initialize_registers_front_end_and_admin_hooks(): void {
		$component = new Icons();

		Actions\expectAdded( 'wp_enqueue_scripts' )->once()->with( array( $component, 'enqueue_icon_styles' ) );
		Actions\expectAdded( 'admin_enqueue_scripts' )->once()->with( array( $component, 'enqueue_icon_styles' ) );

		$component->initialize();
		$this->addToAssertionCount( 1 );
	}

	public function test_nothing_enqueued_without_icon_font(): void {
		Functions\expect( 'wp_enqueue_style' )->never();
		Functions\expect( 'wp_add_inline_style' )->never();

		( new Icons() )->enqueue_icon_styles();
		$this->addToAssertionCount( 1 );
	}

	public function test_built_icon_font_enqueued_with_size_utilities(): void {
		$this->with_css( 'dist/icons/flaticon.css' );

		Functions\expect( 'wp_enqueue_style' )
			->once()
			->with(
				'stratawp-icons',
				'https://example.test/wp-content/themes/strata/dist/icons/flaticon.css',
				array(),
				substr( (string) hash_file( 'sha256', $this->dir . '/dist/icons/flaticon.css' ), 0, 12 )
			);
		Functions\expect( 'wp_add_inline_style' )
			->once()
			->with( 'stratawp-icons', \Mockery::pattern( '/\.strata-icon--sm\s*\{/' ) );

		( new Icons() )->enqueue_icon_styles();
		$this->addToAssertionCount( 1 );
	}

	public function test_source_icon_font_used_when_not_built(): void {
		$this->with_css( 'src/icons/flaticon.css' );

		Functions\expect( 'wp_enqueue_style' )
			->once()
			->with( 'stratawp-icons', 'https://example.test/wp-content/themes/strata/src/icons/flaticon.css', array(), \Mockery::pattern( '/^[0-9a-f]{12}$/' ) );
		Functions\when( 'wp_add_inline_style' )->justReturn( true );

		( new Icons() )->enqueue_icon_styles();
		$this->addToAssertionCount( 1 );
	}

	public function test_custom_path_enqueued_when_file_exists(): void {
		$this->with_css( 'assets/fonts/icons.css' );

		Functions\expect( 'wp_enqueue_style' )
			->once()
			->with( 'stratawp-icons', 'https://example.test/wp-content/themes/strata/assets/fonts/icons.css', array(), \Mockery::pattern( '/^[0-9a-f]{12}$/' ) );
		Functions\when( 'wp_add_inline_style' )->justReturn( true );

		( new Icons( '/assets/fonts/icons.css' ) )->enqueue_icon_styles();
		$this->addToAssertionCount( 1 );
	}

	public function test_custom_path_ignores_auto_detected_font_when_missing(): void {
		$this->with_css( 'dist/icons/flaticon.css' );

		Functions\expect( 'wp_enqueue_style' )->never();

		( new Icons( 'assets/fonts/missing.css' ) )->enqueue_icon_styles();
		$this->addToAssertionCount( 1 );
	}
}
