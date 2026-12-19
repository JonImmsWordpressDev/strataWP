<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Filters;
use Brain\Monkey\Functions;
use Mockery;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\BlockStyles;

final class BlockStylesTest extends TestCase {
    /** @var string[] */
    private array $tempDirs = array();

    protected function setUp(): void {
        parent::setUp();
        Monkey\setUp();
        Functions\stubTranslationFunctions();
    }

    protected function tearDown(): void {
        foreach ($this->tempDirs as $dir) {
            $this->removeDir($dir);
        }
        $this->tempDirs = array();
        Monkey\tearDown();
        parent::tearDown();
    }

    public function test_get_slug_returns_block_styles(): void {
        $this->assertSame('block-styles', (new BlockStyles())->get_slug());
    }

    public function test_initialize_hooks_init_twice(): void {
        $component = new BlockStyles();

        Monkey\Actions\expectAdded('init')->once()->with(array($component, 'register_block_styles'));
        Monkey\Actions\expectAdded('init')->once()->with(array($component, 'enqueue_core_block_css'));

        $component->initialize();
        $this->addToAssertionCount(1);
    }

    public function test_registers_every_default_style_for_each_block(): void {
        // columns-reverse on one block, plus shadow-light, shadow-solid and
        // hidden-mobile on four blocks each: 1 + 3 * 4 = 13.
        Functions\expect('register_block_style')
            ->once()
            ->with(
                'core/columns',
                Mockery::on(
                    fn ($a) => $a['name'] === 'columns-reverse'
                        && str_contains($a['inline_style'], 'max-width: 782px')
                        && str_contains($a['inline_style'], 'flex-direction: column-reverse')
                )
            );
        Functions\expect('register_block_style')
            ->once()
            ->with(
                'core/image',
                Mockery::on(
                    fn ($a) => $a['name'] === 'hidden-mobile'
                        && str_contains($a['inline_style'], 'max-width: 600px')
                        && str_contains($a['inline_style'], 'display: none !important')
                )
            );
        Functions\expect('register_block_style')
            ->once()
            ->with(
                'core/group',
                Mockery::on(
                    fn ($a) => $a['name'] === 'shadow-light'
                        && $a['inline_style'] === '.is-style-shadow-light { box-shadow: var(--wp--preset--shadow--light); }'
                )
            );
        Functions\expect('register_block_style')->times(10);

        (new BlockStyles())->register_block_styles();
        $this->addToAssertionCount(1);
    }

    public function test_default_styles_cover_the_four_utilities(): void {
        $styles = (new BlockStyles())->get_block_styles();

        $this->assertSame(
            array('columns-reverse', 'shadow-light', 'shadow-solid', 'hidden-mobile'),
            array_column($styles, 'name')
        );
        $this->assertSame(array('core/columns'), $styles[0]['blocks']);
        foreach (array(1, 2, 3) as $index) {
            $this->assertSame(
                array('core/group', 'core/columns', 'core/column', 'core/image'),
                $styles[$index]['blocks']
            );
        }
        $this->assertSame('Reverse on mobile', $styles[0]['label']);
    }

    public function test_block_styles_are_filterable(): void {
        Filters\expectApplied('stratawp_block_styles')->once()->andReturn(array());
        Functions\expect('register_block_style')->never();

        (new BlockStyles())->register_block_styles();
        $this->addToAssertionCount(1);
    }

    public function test_enqueues_core_block_css_from_the_theme(): void {
        $root = $this->makeTheme(array('navigation'));
        $this->stubTheme($root, $root);

        $path = $root . '/assets/css/blocks/core/navigation.css';
        Functions\expect('wp_enqueue_block_style')
            ->once()
            ->with(
                'core/navigation',
                Mockery::on(
                    fn ($a) => $a['handle'] === 'stratawp-core-navigation'
                        && $a['src'] === 'https://example.test/parent/assets/css/blocks/core/navigation.css'
                        && $a['path'] === $path
                        && is_string($a['ver'])
                        && $a['ver'] === substr((string) hash_file('sha256', $path), 0, 12)
                )
            );

        (new BlockStyles())->enqueue_core_block_css();
        $this->addToAssertionCount(1);
    }

    public function test_child_theme_core_block_css_is_enqueued_too(): void {
        $parent = $this->makeTheme(array('navigation'));
        $child  = $this->makeTheme(array('button'));
        $this->stubTheme($parent, $child);

        $calls = array();
        Functions\expect('wp_enqueue_block_style')
            ->twice()
            ->andReturnUsing(
                function (string $block, array $args) use (&$calls) {
                    $calls[] = array($block, $args['handle'], $args['src'], $args['path']);
                }
            );

        (new BlockStyles())->enqueue_core_block_css();

        $this->assertSame(
            array(
                array(
                    'core/navigation',
                    'stratawp-core-navigation',
                    'https://example.test/parent/assets/css/blocks/core/navigation.css',
                    $parent . '/assets/css/blocks/core/navigation.css',
                ),
                array(
                    'core/button',
                    'stratawp-child-core-button',
                    'https://example.test/child/assets/css/blocks/core/button.css',
                    $child . '/assets/css/blocks/core/button.css',
                ),
            ),
            $calls
        );
    }

    public function test_core_block_css_files_load_in_sorted_order(): void {
        $root = $this->makeTheme(array('template-part', 'button', 'navigation'));
        $this->stubTheme($root, $root);

        $blocks = array();
        Functions\expect('wp_enqueue_block_style')
            ->times(3)
            ->andReturnUsing(
                function (string $block) use (&$blocks) {
                    $blocks[] = $block;
                }
            );

        (new BlockStyles())->enqueue_core_block_css();

        $this->assertSame(array('core/button', 'core/navigation', 'core/template-part'), $blocks);
    }

    public function test_no_core_block_css_directory_enqueues_nothing(): void {
        $root = $this->makeDir();
        $this->stubTheme($root, $root);

        Functions\expect('wp_enqueue_block_style')->never();

        (new BlockStyles())->enqueue_core_block_css();
        $this->addToAssertionCount(1);
    }

    /**
     * @param string[] $names Core block CSS files to create, without extension.
     */
    private function makeTheme(array $names): string {
        $root = $this->makeDir();
        mkdir($root . '/assets/css/blocks/core', 0777, true);
        foreach ($names as $name) {
            file_put_contents($root . '/assets/css/blocks/core/' . $name . '.css', '.x { color: inherit; }');
        }
        // A non-CSS file in the folder is ignored.
        file_put_contents($root . '/assets/css/blocks/core/README.md', 'notes');
        return $root;
    }

    private function makeDir(): string {
        $dir = sys_get_temp_dir() . '/stratawp-block-styles-' . uniqid('', true);
        mkdir($dir, 0777, true);
        $this->tempDirs[] = $dir;
        return $dir;
    }

    private function stubTheme(string $template, string $stylesheet): void {
        Functions\when('get_template_directory')->justReturn($template);
        Functions\when('get_stylesheet_directory')->justReturn($stylesheet);
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/parent');
        Functions\when('get_stylesheet_directory_uri')->justReturn(
            $template === $stylesheet ? 'https://example.test/parent' : 'https://example.test/child'
        );
    }

    private function removeDir(string $dir): void {
        if (!is_dir($dir)) {
            return;
        }
        $items = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS),
            \RecursiveIteratorIterator::CHILD_FIRST
        );
        foreach ($items as $item) {
            $item->isDir() ? rmdir($item->getPathname()) : unlink($item->getPathname());
        }
        rmdir($dir);
    }
}
