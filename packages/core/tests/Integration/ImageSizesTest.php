<?php

declare(strict_types=1);

namespace StrataWP\Tests\Integration;

use StrataWP\Components\ImageSizes;

final class ImageSizesTest extends IntegrationTestCase {
    public function set_up(): void {
        parent::set_up();
        (new ImageSizes())->initialize();
    }

    public function test_strata_picture_wraps_a_built_image_with_its_avif_and_webp_siblings(): void {
        $dist = get_template_directory_uri() . '/dist/images/';

        $html = strata_get_picture('images/hero.png', array('alt' => 'Hero', 'class' => 'hero'));

        $this->assertSame(
            '<picture>'
            . '<source type="image/avif" srcset="' . $dist . 'hero.avif">'
            . '<source type="image/webp" srcset="' . $dist . 'hero.webp">'
            . '<img src="' . $dist . 'hero.png" alt="Hero" class="hero" width="4" height="3">'
            . '</picture>',
            $html
        );
    }

    public function test_strata_picture_falls_back_to_a_plain_img_and_refuses_missing_or_unsafe_paths(): void {
        $dist = get_template_directory_uri() . '/dist/images/';

        $this->assertSame(
            '<img src="' . $dist . 'plain.png" alt="" width="4" height="3">',
            strata_get_picture('images/plain.png')
        );
        $this->assertSame('', strata_get_picture('images/nope.png'));
        $this->assertSame('', strata_get_picture('../style.css'));
    }

    public function test_core_image_block_showing_a_theme_image_renders_as_picture(): void {
        $src  = get_template_directory_uri() . '/dist/images/hero.png';
        $html = do_blocks(
            '<!-- wp:image --><figure class="wp-block-image"><img src="' . esc_url($src) . '" alt="Hero"/></figure><!-- /wp:image -->'
        );

        $this->assertMatchesRegularExpression(
            '#<picture><source type="image/avif" srcset="[^"]+/hero\.avif"><source type="image/webp" srcset="[^"]+/hero\.webp"><img [^>]*src="' . preg_quote(esc_url($src), '#') . '"#',
            $html
        );
    }

    public function test_core_image_blocks_without_siblings_or_outside_the_theme_are_left_alone(): void {
        $plain    = get_template_directory_uri() . '/dist/images/plain.png';
        $external = 'https://example.com/dist/images/hero.png';

        foreach (array($plain, $external) as $src) {
            $html = do_blocks(
                '<!-- wp:image --><figure class="wp-block-image"><img src="' . esc_url($src) . '" alt=""/></figure><!-- /wp:image -->'
            );

            $this->assertStringNotContainsString('<picture', $html);
            $this->assertStringContainsString(esc_url($src), $html);
        }
    }
}
