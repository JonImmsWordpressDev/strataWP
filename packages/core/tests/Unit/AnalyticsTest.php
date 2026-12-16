<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\Analytics;

final class AnalyticsTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\when( 'apply_filters' )->returnArg( 2 );
		Functions\when( 'headers_sent' )->justReturn( false );
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	private function with_mode( string $mode ): void {
		Functions\when( 'get_option' )->alias(
			fn( $name, $fallback = false ) => 'stratawp_analytics_exclude_mode' === $name ? $mode : $fallback
		);
	}

	public function test_slug(): void {
		$this->assertSame( 'analytics', ( new Analytics() )->get_slug() );
	}

	public function test_initialize_registers_hooks(): void {
		$component = new Analytics();

		Actions\expectAdded( 'init' )->once()->with( array( $component, 'set_dev_cookie' ) );
		Actions\expectAdded( 'admin_menu' )->once()->with( array( $component, 'register_admin_menu' ) );
		Actions\expectAdded( 'admin_init' )->once()->with( array( $component, 'register_settings' ) );

		$component->initialize();
		$this->addToAssertionCount( 1 );
	}

	public function test_register_settings_uses_sanitize_callback(): void {
		$component = new Analytics();
		$captured  = array();

		Functions\expect( 'register_setting' )
			->once()
			->andReturnUsing(
				function ( $group, $name, $args ) use ( &$captured ) {
					$captured = array( $group, $name, $args );
					return true;
				}
			);

		$component->register_settings();

		$this->assertSame( 'stratawp_analytics', $captured[0] );
		$this->assertSame( 'stratawp_analytics_exclude_mode', $captured[1] );
		$this->assertSame( 'string', $captured[2]['type'] );
		$this->assertSame( Analytics::MODE_DISABLED, $captured[2]['default'] );
		$this->assertSame( array( $component, 'sanitize_exclusion_mode' ), $captured[2]['sanitize_callback'] );
		$this->assertIsCallable( $captured[2]['sanitize_callback'] );
	}

	public function test_sanitize_keeps_valid_modes(): void {
		$component = new Analytics();

		$this->assertSame( Analytics::MODE_ADMINS, $component->sanitize_exclusion_mode( 'admins' ) );
		$this->assertSame( Analytics::MODE_LOGGED_IN, $component->sanitize_exclusion_mode( 'logged_in' ) );
		$this->assertSame( Analytics::MODE_DISABLED, $component->sanitize_exclusion_mode( 'disabled' ) );
	}

	public function test_sanitize_falls_back_to_disabled(): void {
		$component = new Analytics();

		$this->assertSame( Analytics::MODE_DISABLED, $component->sanitize_exclusion_mode( 'everyone' ) );
		$this->assertSame( Analytics::MODE_DISABLED, $component->sanitize_exclusion_mode( 'ADMINS' ) );
		$this->assertSame( Analytics::MODE_DISABLED, $component->sanitize_exclusion_mode( '' ) );
	}

	public function test_exclusion_mode_is_filterable(): void {
		$this->with_mode( Analytics::MODE_DISABLED );
		Functions\when( 'apply_filters' )->alias(
			fn( $hook, $value ) => 'stratawp_analytics_exclude_mode' === $hook ? Analytics::MODE_ADMINS : $value
		);

		$this->assertSame( Analytics::MODE_ADMINS, ( new Analytics() )->get_exclusion_mode() );
	}

	public function test_cookie_set_for_administrator_in_admin_mode(): void {
		$this->with_mode( Analytics::MODE_ADMINS );
		Functions\when( 'current_user_can' )->alias( fn( $cap ) => 'manage_options' === $cap );
		Functions\when( 'is_ssl' )->justReturn( true );

		Functions\expect( 'setcookie' )
			->once()
			->with( 'dev', 'true', \Mockery::type( 'int' ), '/', '', true, false )
			->andReturn( true );

		( new Analytics() )->set_dev_cookie();
		$this->addToAssertionCount( 1 );
	}

	public function test_cookie_not_secure_without_ssl(): void {
		$this->with_mode( Analytics::MODE_ADMINS );
		Functions\when( 'current_user_can' )->justReturn( true );
		Functions\when( 'is_ssl' )->justReturn( false );

		Functions\expect( 'setcookie' )
			->once()
			->with( 'dev', 'true', \Mockery::type( 'int' ), '/', '', false, false )
			->andReturn( true );

		( new Analytics() )->set_dev_cookie();
		$this->addToAssertionCount( 1 );
	}

	public function test_cookie_expires_in_one_hour(): void {
		$this->with_mode( Analytics::MODE_ADMINS );
		Functions\when( 'current_user_can' )->justReturn( true );
		Functions\when( 'is_ssl' )->justReturn( true );
		$expires = 0;

		Functions\expect( 'setcookie' )
			->once()
			->andReturnUsing(
				function ( $name, $value, $expiry ) use ( &$expires ) {
					$expires = $expiry;
					return true;
				}
			);

		$before = time();
		( new Analytics() )->set_dev_cookie();

		$this->assertGreaterThanOrEqual( $before + 3600, $expires );
		$this->assertLessThanOrEqual( time() + 3600, $expires );
	}

	public function test_cookie_not_set_for_non_administrator_in_admin_mode(): void {
		$this->with_mode( Analytics::MODE_ADMINS );
		Functions\when( 'current_user_can' )->justReturn( false );
		Functions\when( 'is_user_logged_in' )->justReturn( true );
		Functions\when( 'is_ssl' )->justReturn( true );

		Functions\expect( 'setcookie' )->never();

		( new Analytics() )->set_dev_cookie();
		$this->addToAssertionCount( 1 );
	}

	public function test_cookie_not_set_when_disabled(): void {
		$this->with_mode( Analytics::MODE_DISABLED );
		Functions\when( 'current_user_can' )->justReturn( true );
		Functions\when( 'is_user_logged_in' )->justReturn( true );

		Functions\expect( 'setcookie' )->never();

		( new Analytics() )->set_dev_cookie();
		$this->addToAssertionCount( 1 );
	}

	public function test_cookie_set_for_any_logged_in_user_in_logged_in_mode(): void {
		$this->with_mode( Analytics::MODE_LOGGED_IN );
		Functions\when( 'current_user_can' )->justReturn( false );
		Functions\when( 'is_user_logged_in' )->justReturn( true );
		Functions\when( 'is_ssl' )->justReturn( true );

		Functions\expect( 'setcookie' )->once()->andReturn( true );

		( new Analytics() )->set_dev_cookie();
		$this->addToAssertionCount( 1 );
	}

	public function test_cookie_not_set_for_visitors_in_logged_in_mode(): void {
		$this->with_mode( Analytics::MODE_LOGGED_IN );
		Functions\when( 'current_user_can' )->justReturn( false );
		Functions\when( 'is_user_logged_in' )->justReturn( false );

		Functions\expect( 'setcookie' )->never();

		( new Analytics() )->set_dev_cookie();
		$this->addToAssertionCount( 1 );
	}

	public function test_cookie_not_set_after_headers_sent(): void {
		$this->with_mode( Analytics::MODE_ADMINS );
		Functions\when( 'current_user_can' )->justReturn( true );
		Functions\when( 'headers_sent' )->justReturn( true );

		Functions\expect( 'setcookie' )->never();

		( new Analytics() )->set_dev_cookie();
		$this->addToAssertionCount( 1 );
	}
}
