<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use StrataWP\ComponentInterface;
use StrataWP\Theme;

final class ConsoleCreditTest extends TestCase {
    protected function setUp(): void { parent::setUp(); Monkey\setUp(); }
    protected function tearDown(): void { Monkey\tearDown(); parent::tearDown(); }

    private function theme(): Theme {
        Functions\when('apply_filters')->returnArg(2);
        $component = new class () implements ComponentInterface {
            public function get_slug(): string { return 'noop'; }
            public function initialize(): void {}
        };
        return new Theme(array($component));
    }

    public function test_version_matches_the_cli_package_version(): void {
        $package = json_decode(
            (string) file_get_contents(dirname(__DIR__, 3) . '/cli/package.json'),
            true
        );
        $this->assertSame($package['version'], Theme::VERSION);
    }

    public function test_initialize_hooks_the_credit_into_front_end_footer_scripts(): void {
        $theme = $this->theme();
        Functions\when('do_action')->justReturn(null);
        $theme->initialize();
        $this->assertNotFalse(has_action('wp_print_footer_scripts', array($theme, 'print_console_credit')));
    }

    public function test_filter_prints_the_credit_without_the_version(): void {
        $theme = $this->theme();
        Functions\when('apply_filters')->justReturn(true);
        Functions\when('wp_json_encode')->alias('json_encode');
        $printed = null;
        Functions\when('wp_print_inline_script_tag')->alias(function (string $js) use (&$printed): void {
            $printed = $js;
        });
        $theme->print_console_credit();
        $this->assertSame(
            'console.info("This site proudly runs on the StrataWP theme framework");',
            $printed
        );
        $this->assertStringNotContainsString(Theme::VERSION, (string) $printed);
    }

    public function test_credit_is_off_unless_the_filter_turns_it_on(): void {
        $theme = $this->theme();
        Functions\when('apply_filters')->returnArg(2);
        Functions\expect('wp_print_inline_script_tag')->never();
        $theme->print_console_credit();
        $this->addToAssertionCount(1);
    }
}
