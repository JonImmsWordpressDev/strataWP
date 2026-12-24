<?php

declare(strict_types=1);

namespace StrataWP\Tests\Integration;

use StrataWP\Components\Setup;

final class SetupTest extends IntegrationTestCase {
    public function test_a_menu_of_pages_is_one_list(): void {
        self::factory()->post->create(array('post_type' => 'page', 'post_title' => 'About'));
        self::factory()->post->create(array('post_type' => 'page', 'post_title' => 'Contact'));
        (new Setup())->initialize();

        $html = do_blocks('<!-- wp:navigation --><!-- wp:page-list /--><!-- /wp:navigation -->');

        $this->assertStringContainsString('About', $html);
        $this->assertStringContainsString('Contact', $html);
        $this->assertSame(1, substr_count($html, '<ul'), $html);
        $this->assertDoesNotMatchRegularExpression('/<ul[^>]*>\s*<ul/', $html);
        $this->assertStringContainsString('<ul class="wp-block-page-list', do_blocks('<!-- wp:page-list /-->'));
    }
}
