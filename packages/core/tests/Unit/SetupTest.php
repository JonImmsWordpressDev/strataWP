<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Filters;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\Setup;

final class SetupTest extends TestCase {

    /** @var string[] */
    private array $tmp_dirs = [];

    protected function setUp(): void {
        parent::setUp();
        Monkey\setUp();
        unset($GLOBALS['content_width']);
        Functions\when('wp_json_file_decode')->alias(
            fn (string $path) => json_decode((string) file_get_contents($path), true)
        );
    }

    protected function tearDown(): void {
        Monkey\tearDown();
        foreach ($this->tmp_dirs as $dir) {
            if (is_file($dir . '/theme.json')) {
                unlink($dir . '/theme.json');
            }
            if (is_dir($dir)) {
                rmdir($dir);
            }
        }
        unset($GLOBALS['content_width']);
        parent::tearDown();
    }

    /**
     * Make a temp theme dir, with a theme.json holding the content size when given.
     *
     * @param string|null $content_size Value for settings.layout.contentSize, or null to omit it.
     * @param bool        $with_file    Whether to write a theme.json at all.
     */
    private function make_theme_dir(?string $content_size, bool $with_file = true): string {
        $dir = sys_get_temp_dir() . '/stratawp-setup-' . uniqid('', true);
        mkdir($dir);
        $this->tmp_dirs[] = $dir;
        if ($with_file) {
            $layout = null === $content_size ? [] : ['contentSize' => $content_size];
            file_put_contents($dir . '/theme.json', json_encode(['settings' => ['layout' => $layout]]));
        }
        return $dir;
    }

    private function use_dirs(string $child, string $parent): void {
        Functions\when('get_stylesheet_directory')->justReturn($child);
        Functions\when('get_template_directory')->justReturn($parent);
    }

    public function test_get_slug_returns_setup(): void {
        $this->assertSame('setup', (new Setup())->get_slug());
    }

    public function test_initialize_registers_after_setup_theme_actions(): void {
        Actions\expectAdded('after_setup_theme')->times(3);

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

    public function test_restrict_patterns_removes_core_and_remote_patterns_by_default(): void {
        Functions\expect('remove_theme_support')->once()->with('core-block-patterns');
        Filters\expectAdded('should_load_remote_block_patterns')->once()->with('__return_false');

        (new Setup())->restrict_patterns();
        $this->addToAssertionCount(1);
    }

    public function test_restrict_patterns_does_nothing_when_filtered_off(): void {
        Filters\expectApplied('stratawp_theme_patterns_only')->andReturn(false);
        Functions\expect('remove_theme_support')->never();
        Filters\expectAdded('should_load_remote_block_patterns')->never();

        (new Setup())->restrict_patterns();
        $this->addToAssertionCount(1);
    }

    public function test_content_width_reads_px_content_size(): void {
        $this->use_dirs($this->make_theme_dir('720px'), $this->make_theme_dir('999px'));

        (new Setup())->setup_content_width();

        $this->assertSame(720, $GLOBALS['content_width']);
    }

    /**
     * @dataProvider non_px_values
     */
    public function test_content_width_falls_back_to_1200_for_non_px_values(?string $value): void {
        $dir = $this->make_theme_dir($value);
        $this->use_dirs($dir, $dir);

        (new Setup())->setup_content_width();

        $this->assertSame(1200, $GLOBALS['content_width']);
    }

    public function test_non_px_child_value_does_not_fall_through_to_parent(): void {
        $this->use_dirs($this->make_theme_dir('45rem'), $this->make_theme_dir('720px'));

        (new Setup())->setup_content_width();

        $this->assertSame(1200, $GLOBALS['content_width']);
    }

    /** @return array<string, array{0: string|null}> */
    public static function non_px_values(): array {
        return [
            'rem'   => ['45rem'],
            'clamp' => ['clamp(30rem, 50vw, 60rem)'],
            'none'  => [null],
        ];
    }

    public function test_child_theme_content_size_wins_and_falls_back_to_parent(): void {
        $this->use_dirs($this->make_theme_dir('640px'), $this->make_theme_dir('720px'));
        (new Setup())->setup_content_width();
        $this->assertSame(640, $GLOBALS['content_width']);

        $this->use_dirs($this->make_theme_dir(null), $this->make_theme_dir('720px'));
        (new Setup())->setup_content_width();
        $this->assertSame(720, $GLOBALS['content_width']);
    }

    public function test_child_theme_without_theme_json_falls_back_to_parent(): void {
        $this->use_dirs($this->make_theme_dir(null, false), $this->make_theme_dir('720px'));

        (new Setup())->setup_content_width();

        $this->assertSame(720, $GLOBALS['content_width']);
    }

    public function test_content_width_filter_still_applies(): void {
        $dir = $this->make_theme_dir('720px');
        $this->use_dirs($dir, $dir);
        Filters\expectApplied('stratawp_content_width')->once()->with(720)->andReturn(900);

        (new Setup())->setup_content_width();

        $this->assertSame(900, $GLOBALS['content_width']);
    }

    /** @param array<string, mixed> $context */
    private function page_list(string $html, array $context): string {
        $block = new class($context) {
            /** @param array<string, mixed> $context */
            public function __construct(public array $context) {}
        };
        return (new Setup())->unwrap_menu_page_list($html, array(), $block);
    }

    public function test_page_list_in_a_menu_loses_its_own_list(): void {
        // WordPress puts the items in the menu's own <ul>; a <ul> right inside a <ul> is invalid.
        $items = '<li class="a"><a href="/a">A</a><ul class="sub"><li>B</li></ul></li><li><a href="/c">C</a></li>';
        $html  = "<ul class=\"wp-block-page-list\">{$items}</ul>";

        $this->assertSame($items, $this->page_list($html, array('showSubmenuIcon' => true)));
    }

    public function test_page_list_elsewhere_keeps_its_list(): void {
        $html = '<ul class="wp-block-page-list"><li>A</li></ul>';

        $this->assertSame($html, $this->page_list($html, array()));
    }

    public function test_page_list_without_its_own_list_is_unchanged(): void {
        // In a submenu WordPress already leaves the list out.
        $html = '<li>A<ul class="sub"><li>B</li></ul></li>';

        $this->assertSame($html, $this->page_list($html, array('showSubmenuIcon' => true)));
        $this->assertSame('', $this->page_list('', array('showSubmenuIcon' => true)));
    }
}
