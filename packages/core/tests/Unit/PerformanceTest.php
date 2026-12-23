<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\Performance;

final class PerformanceTest extends TestCase {
    protected function setUp(): void { parent::setUp(); Monkey\setUp(); }
    protected function tearDown(): void { Monkey\tearDown(); parent::tearDown(); }

    public function test_defer_applied_to_default_handle(): void {
        Functions\when('apply_filters')->alias(function ($hook, $value) { return $value; });
        $out = (new Performance())->add_async_defer('<script src="x"></script>', 'stratawp-main', 'x');
        $this->assertStringContainsString('<script defer ', $out);
    }

    public function test_async_applied_when_handle_in_async_filter(): void {
        Functions\when('apply_filters')->alias(function ($hook, $value) {
            if ('stratawp_async_scripts' === $hook) { return array('my-async'); }
            return $value;
        });
        $out = (new Performance())->add_async_defer('<script src="x"></script>', 'my-async', 'x');
        $this->assertStringContainsString('<script async ', $out);
        $this->assertStringNotContainsString('defer', $out);
    }

    public function test_untouched_handle_unchanged(): void {
        Functions\when('apply_filters')->alias(function ($hook, $value) { return $value; });
        $tag = '<script src="x"></script>';
        $this->assertSame($tag, (new Performance())->add_async_defer($tag, 'other', 'x'));
    }

    private const VIEW = '@wordpress/block-library/navigation/view';
    private const SIMPLE_NAV = '<nav data-wp-interactive="core/navigation"><button class="wp-block-navigation__responsive-container-open"></button></nav>';
    private const SUBMENU_NAV = '<nav data-wp-interactive="core/navigation"><li class="has-child"></li></nav>';

    /** @param array<string, list<string>> $queued Module id => static dependencies. */
    private function lazyNavigation(bool $enabled, array $queued, string ...$navs): Performance {
        Functions\when('apply_filters')->alias(function ($hook, $value) use ($enabled) {
            return 'stratawp_lazy_navigation' === $hook ? $enabled : $value;
        });
        Functions\when('wp_script_modules')->justReturn(new class($queued) {
            /** @param array<string, list<string>> $queued */
            public function __construct(private array $queued) {}
            public function get_queue(): array { return array_keys($this->queued); }
            public function get_registered(string $id): ?array {
                $deps = $this->queued[$id] ?? array();
                return array('dependencies' => array_map(fn ($d) => array('id' => $d, 'import' => 'static'), $deps));
            }
        });
        $performance = new Performance();
        foreach ($navs as $nav) { $this->assertSame($nav, $performance->note_navigation($nav)); }
        return $performance;
    }

    private function footer(Performance $performance): string {
        ob_start();
        $performance->print_navigation_loader();
        return (string) ob_get_clean();
    }

    public function test_lazy_navigation_swaps_the_view_module_for_a_loader(): void {
        $p = $this->lazyNavigation(true, array(self::VIEW => array('@wordpress/interactivity'), 'stratawp-main' => array()), self::SIMPLE_NAV);
        Functions\expect('wp_dequeue_script_module')->once()->with(self::VIEW);
        Functions\expect('wp_enqueue_script_module')->once()->with('stratawp/lazy-navigation');
        Functions\expect('wp_register_script_module')->once()->with(
            'stratawp/lazy-navigation', '', array(array('id' => self::VIEW, 'import' => 'dynamic'))
        );
        Functions\expect('wp_print_inline_script_tag')->once()->with(\Mockery::pattern('#import\\("@wordpress/block-library/navigation/view"\\)#'));
        $p->maybe_defer_navigation();
        $this->footer($p);
        $this->addToAssertionCount(1);
    }

    /** @return array<string, array{bool, array<string, list<string>>, list<string>}> */
    public static function eagerNavigation(): array {
        $view = array(self::VIEW => array('@wordpress/interactivity'));
        return array(
            'the filter is off' => array(false, $view, array(self::SIMPLE_NAV)),
            'a menu has submenus' => array(true, $view, array(self::SIMPLE_NAV, self::SUBMENU_NAV)),
            'another block needs the runtime' => array(true, $view + array('core/image/view' => array('@wordpress/interactivity')), array(self::SIMPLE_NAV)),
            'the page has no interactive menu' => array(true, array('stratawp-main' => array()), array()),
        );
    }

    /**
     * @dataProvider eagerNavigation
     * @param array<string, list<string>> $queued
     * @param list<string>                $navs
     */
    public function test_navigation_script_is_left_alone_when(bool $enabled, array $queued, array $navs): void {
        $p = $this->lazyNavigation($enabled, $queued, ...$navs);
        Functions\expect('wp_dequeue_script_module')->never();
        Functions\expect('wp_enqueue_script_module')->never();
        $p->maybe_defer_navigation();
        $this->assertSame('', $this->footer($p));
    }

    public function test_navigation_script_is_left_alone_before_wordpress_7(): void {
        $p = $this->lazyNavigation(true, array(), self::SIMPLE_NAV);
        Functions\when('wp_script_modules')->justReturn(new \stdClass());
        Functions\expect('wp_dequeue_script_module')->never();
        $p->maybe_defer_navigation();
        $this->assertSame('', $this->footer($p));
    }
}
