<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\Setup;

final class SetupTest extends TestCase {

    protected function setUp(): void {
        parent::setUp();
        Monkey\setUp();
    }

    protected function tearDown(): void {
        Monkey\tearDown();
        parent::tearDown();
    }

    public function test_get_slug_returns_setup(): void {
        $this->assertSame('setup', (new Setup())->get_slug());
    }

    public function test_initialize_registers_after_setup_theme_actions(): void {
        Actions\expectAdded('after_setup_theme')->twice();

        (new Setup())->initialize();
    }

    public function test_setup_theme_declares_editor_styles_without_a_fixed_stylesheet(): void {
        // The canvas stylesheet comes from the manifest (Assets::register_editor_styles);
        // Setup only declares the support and never adds a fixed path.
        Functions\when('load_theme_textdomain')->justReturn(true);
        Functions\when('get_template_directory')->justReturn('/srv/themes/t');
        Functions\expect('add_theme_support')->once()->with('editor-styles');
        Functions\expect('add_theme_support')
            ->zeroOrMoreTimes()
            ->withArgs(fn (string $feature, ...$args) => $feature !== 'editor-styles');
        Functions\expect('add_editor_style')->never();

        (new Setup())->setup_theme();
        $this->addToAssertionCount(1);
    }
}
