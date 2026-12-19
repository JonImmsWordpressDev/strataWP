<?php

declare(strict_types=1);

namespace StrataWP\Tests\Integration;

use StrataWP\Components\Assets;

final class AssetsTest extends IntegrationTestCase {
    public function test_main_entry_is_enqueued_as_a_script_module_with_its_chunks_and_css(): void {
        (new Assets())->enqueue_assets();

        $dist = get_template_directory_uri() . '/dist/';

        $modules = $this->printedScriptModules();
        $this->assertStringContainsString($dist . 'assets/main-a1b2c3.js', $modules);
        $this->assertStringContainsString('stratawp-chunk-assets/vendor-d4e5f6.js', $modules);
        $this->assertStringContainsString($dist . 'assets/vendor-d4e5f6.js', $modules);

        $this->assertTrue(wp_style_is('stratawp-main-0', 'enqueued'));
        $this->assertSame($dist . 'assets/main-a1b2c3.css', wp_styles()->registered['stratawp-main-0']->src);
        // Versioned by the stylesheet's own contents, so an unchanged file keeps its URL.
        $this->assertSame(
            substr((string) hash_file('sha256', FixtureTheme::dir() . '/dist/assets/main-a1b2c3.css'), 0, 12),
            wp_styles()->registered['stratawp-main-0']->ver
        );

        // CSS a shared chunk imports is listed on the chunk, not the entry.
        $chunk_style = 'stratawp-chunk-assets/vendor-d4e5f6.js-0';
        $this->assertTrue(wp_style_is($chunk_style, 'enqueued'));
        $this->assertSame($dist . 'assets/vendor-d4e5f6.css', wp_styles()->registered[$chunk_style]->src);

        // Vite never writes a `dependencies` key, so a module entry ignores one
        // instead of enqueueing it as classic scripts (see FixtureTheme).
        $this->assertFalse(wp_script_is('wp-i18n', 'enqueued'));
    }

    public function test_hooks_enqueue_assets_on_wp_enqueue_scripts(): void {
        (new Assets())->initialize();

        do_action('wp_enqueue_scripts');

        $this->assertTrue(wp_style_is('stratawp-main-0', 'enqueued'));
    }

    public function test_editor_css_from_the_manifest_reaches_the_editor_canvas(): void {
        remove_editor_styles();

        (new Assets())->register_editor_styles();

        $this->assertContains('dist/assets/editor-g7h8i9.css', $GLOBALS['editor_styles']);
        $this->assertContains(
            get_template_directory_uri() . '/dist/assets/editor-g7h8i9.css',
            get_editor_stylesheets()
        );
    }

    public function test_nothing_is_enqueued_without_a_manifest(): void {
        $manifest = FixtureTheme::dir() . '/dist/.vite/manifest.json';
        $saved    = (string) file_get_contents($manifest);
        unlink($manifest);

        try {
            (new Assets())->enqueue_assets();
        } finally {
            file_put_contents($manifest, $saved);
        }

        $this->assertFalse(wp_style_is('stratawp-main-0', 'registered'));
        $this->assertStringNotContainsString('main-a1b2c3.js', $this->printedScriptModules());
    }

    private function printedScriptModules(): string {
        $modules = wp_script_modules();

        return get_echo(array($modules, 'print_import_map'))
            . get_echo(array($modules, 'print_enqueued_script_modules'))
            . get_echo(array($modules, 'print_script_module_preloads'));
    }
}
