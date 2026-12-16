<?php

declare(strict_types=1);

namespace StrataWP\Tests\Integration;

use StrataWP\Components\Blocks;
use WP_Block_Type_Registry;

final class BlocksTest extends IntegrationTestCase {
    private const BLOCK = FixtureTheme::SLUG . '/demo';

    public function tear_down(): void {
        if (WP_Block_Type_Registry::get_instance()->is_registered(self::BLOCK)) {
            unregister_block_type(self::BLOCK);
        }
        parent::tear_down();
    }

    public function test_registers_the_blocks_the_generated_file_lists_from_dist_blocks(): void {
        (new Blocks())->register_blocks();

        $block = WP_Block_Type_Registry::get_instance()->get_registered(self::BLOCK);

        $this->assertNotNull($block, 'The demo block should be registered from dist/blocks/demo.');
        $this->assertSame('Demo', $block->title);
        $this->assertTrue($block->is_dynamic());
    }

    public function test_registered_block_renders_through_its_render_php(): void {
        (new Blocks())->register_blocks();

        $html = do_blocks('<!-- wp:' . self::BLOCK . ' {"label":"Rendered on the server"} /-->');

        $this->assertStringContainsString('Rendered on the server', $html);
        $this->assertStringContainsString('wp-block-strata-fixture-demo', $html);
    }

    public function test_registers_on_init_once_initialized(): void {
        (new Blocks())->initialize();

        do_action('init');

        $this->assertTrue(WP_Block_Type_Registry::get_instance()->is_registered(self::BLOCK));
    }

    public function test_skips_listed_names_without_a_block_json(): void {
        (new Blocks())->register_blocks();

        $names = array_keys(WP_Block_Type_Registry::get_instance()->get_all_registered());
        $ours  = array_values(array_filter($names, static fn (string $name): bool => 0 === strpos($name, FixtureTheme::SLUG . '/')));

        // 'missing' has no folder and '../outside' is sanitized to a name with no folder.
        $this->assertSame(array(self::BLOCK), $ours);
    }
}
