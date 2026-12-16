<?php

declare(strict_types=1);

namespace StrataWP\Tests\Integration;

use InvalidArgumentException;
use StrataWP\ComponentInterface;
use StrataWP\Components\Assets;
use StrataWP\Components\Blocks;
use StrataWP\Components\Setup;
use StrataWP\Theme;

final class ThemeTest extends IntegrationTestCase {
    public function test_default_components_boot_and_hook_into_wordpress(): void {
        $theme = new Theme();

        $slugs = array_keys($theme->components());
        foreach (array('setup', 'assets', 'blocks', 'block-styles', 'performance', 'accessibility', 'image-sizes') as $slug) {
            $this->assertContains($slug, $slugs);
        }
        $this->assertContainsOnlyInstancesOf(ComponentInterface::class, $theme->components());
        $this->assertSame($theme, Theme::instance());

        $initialized = did_action('stratawp_initialized');
        $theme->initialize();

        $this->assertSame($initialized + 1, did_action('stratawp_initialized'));

        $assets = $theme->component('assets');
        $this->assertSame(10, has_action('wp_enqueue_scripts', array($assets, 'enqueue_assets')));
        $this->assertSame(10, has_action('init', array($theme->component('blocks'), 'register_blocks')));
        $this->assertSame(10, has_action('wp_print_footer_scripts', array($theme, 'print_console_credit')));
    }

    public function test_component_filter_adds_removes_and_replaces_components(): void {
        $custom = new class () implements ComponentInterface {
            public bool $initialized = false;

            public function get_slug(): string {
                return 'custom';
            }

            public function initialize(): void {
                $this->initialized = true;
            }
        };

        add_filter(
            'stratawp_theme_components',
            static function (array $components) use ($custom): array {
                $components   = array_values(array_filter($components, static fn ($c) => 'blocks' !== $c->get_slug()));
                $components[] = $custom;
                return $components;
            }
        );

        $theme = new Theme(array(new Setup(), new Assets(), new Blocks()));

        $this->assertSame(array('setup', 'assets', 'custom'), array_keys($theme->components()));

        $theme->initialize();

        $this->assertTrue($custom->initialized);
        $hooked = array();
        foreach ($GLOBALS['wp_filter']['init']->callbacks as $callbacks) {
            foreach ($callbacks as $callback) {
                if (is_array($callback['function']) && $callback['function'][0] instanceof Blocks) {
                    $hooked[] = $callback['function'][0];
                }
            }
        }
        $this->assertSame(array(), $hooked, 'The removed Blocks component should not hook init.');

        $this->expectException(InvalidArgumentException::class);
        $theme->component('blocks');
    }

    public function test_filter_returning_a_non_component_is_rejected(): void {
        add_filter(
            'stratawp_theme_components',
            static fn (array $components): array => array_merge($components, array(new \stdClass()))
        );

        $this->expectException(InvalidArgumentException::class);
        new Theme(array(new Setup()));
    }

    public function test_console_credit_prints_on_the_front_end_and_can_be_turned_off(): void {
        $theme = new Theme(array(new Setup()));

        $this->assertStringContainsString('StrataWP', get_echo(array($theme, 'print_console_credit')));

        add_filter('stratawp_console_credit', '__return_false');
        $this->assertSame('', get_echo(array($theme, 'print_console_credit')));
    }
}
