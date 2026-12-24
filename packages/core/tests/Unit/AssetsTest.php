<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\Assets;

final class FakeManifestAssets extends Assets {
    public array $fakeManifest = array();
    protected function get_manifest(): ?array {
        return $this->fakeManifest;
    }
    public function callEnqueue(string $handle, string $src, string $type = 'script'): void {
        $this->enqueue_from_manifest($handle, $src, $type);
    }
}

final class AssetsTest extends TestCase {
    protected function setUp(): void {
        parent::setUp();
        Monkey\setUp();
        Functions\when('wp_get_environment_type')->justReturn('production');
    }
    protected function tearDown(): void { Monkey\tearDown(); parent::tearDown(); }

    public function test_editor_canvas_styles_registered_from_js_entry_css_array(): void {
        // Page-level wp-admin styles never reach the iframed apiVersion 3
        // editor canvas, so the built editor CSS is registered only via
        // add_editor_style(), which WordPress injects into the canvas
        // (issue #41).
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/js/editor.ts' => array(
                'file' => 'js/editor.ABC.js',
                'css'  => array('css/editor.DEF.css'),
            ),
        );

        Functions\expect('add_editor_style')->once()->with('dist/css/editor.DEF.css');

        $assets->register_editor_styles();
        $this->addToAssertionCount(1);
    }

    public function test_editor_canvas_styles_registered_from_legacy_standalone_key(): void {
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/css/editor.css' => array('file' => 'css/editor.OLD.css'),
        );

        Functions\expect('add_editor_style')->once()->with('dist/css/editor.OLD.css');

        $assets->register_editor_styles();
        $this->addToAssertionCount(1);
    }

    public function test_editor_canvas_styles_skip_when_no_editor_entries(): void {
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/js/main.ts' => array('file' => 'js/main.ABC.js'),
        );

        Functions\expect('add_editor_style')->never();

        $assets->register_editor_styles();
        $this->addToAssertionCount(1);
    }

    public function test_initialize_hooks_editor_canvas_style_registration(): void {
        Monkey\Actions\expectAdded('after_setup_theme')->once();
        Monkey\Actions\expectAdded('wp_enqueue_scripts')->twice();
        Monkey\Actions\expectAdded('admin_enqueue_scripts')->never();
        Monkey\Actions\expectAdded('enqueue_block_editor_assets')->once();

        (new FakeManifestAssets())->initialize();
        $this->addToAssertionCount(1);
    }

    public function test_script_entry_also_enqueues_its_css_siblings(): void {
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/wp-content/themes/t');
        Functions\when('get_template_directory')->justReturn('/srv/themes/t');
        // file_exists is a PHP internal — can't be mocked via Brain Monkey without patchwork config.
        // '/srv/themes/t/dist/...' doesn't exist on this machine, so it naturally returns false,
        // triggering the '1.0.0' version fallback. No mock needed.
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/js/main.ts' => array(
                'file' => 'js/main.ABC.js',
                'css'  => array('css/main.DEF.css'),
            ),
        );

        Functions\expect('wp_enqueue_script')->once()
            ->with('stratawp-main', 'https://example.test/wp-content/themes/t/dist/js/main.ABC.js', array(), '1.0.0', true);
        Functions\expect('wp_enqueue_style')->once()
            ->with('stratawp-main-0', 'https://example.test/wp-content/themes/t/dist/css/main.DEF.css', array(), '1.0.0');
        // wp_script_add_data and wp_style_add_data are called by the implementation (Task 5);
        // stub them so they don't cause "undefined function" errors in this Task-1 test.
        Functions\when('wp_script_add_data')->justReturn(true);
        Functions\when('wp_style_add_data')->justReturn(true);

        $assets->callEnqueue('stratawp-main', 'src/js/main.ts', 'script');
        $this->addToAssertionCount(1);
    }

    public function test_script_and_css_get_precache_data(): void {
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/t');
        Functions\when('get_template_directory')->justReturn('/srv/t');
        Functions\when('wp_enqueue_script')->justReturn(null);
        Functions\when('wp_enqueue_style')->justReturn(null);
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/js/main.ts' => array('file' => 'js/main.ABC.js', 'css' => array('css/main.DEF.css')),
        );
        Functions\expect('wp_script_add_data')->once()->with('stratawp-main', 'precache', true);
        Functions\expect('wp_style_add_data')->once()->with('stratawp-main-0', 'precache', true);

        $assets->callEnqueue('stratawp-main', 'src/js/main.ts', 'script');
        $this->addToAssertionCount(1);
    }

    public function test_editor_script_enqueued_with_asset_dependencies(): void {
        $dir = sys_get_temp_dir() . '/stratawp-editor-' . uniqid();
        mkdir($dir . '/dist/editor', 0777, true);
        file_put_contents(
            $dir . '/dist/editor/editor.asset.php',
            "<?php return array( 'dependencies' => array( 'wp-blocks' ), 'version' => 'v1' );"
        );
        Functions\when('get_template_directory')->justReturn($dir);
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/t');

        Functions\expect('wp_enqueue_script')
            ->once()
            ->with('stratawp-editor-script', 'https://example.test/t/dist/editor/editor.js', array('wp-blocks'), 'v1', true);

        (new FakeManifestAssets())->enqueue_editor_script();

        unlink($dir . '/dist/editor/editor.asset.php');
        rmdir($dir . '/dist/editor');
        rmdir($dir . '/dist');
        rmdir($dir);
        $this->addToAssertionCount(1);
    }

    public function test_editor_script_skipped_when_not_built(): void {
        Functions\when('get_template_directory')->justReturn('/nonexistent/stratawp-theme');
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/t');

        Functions\expect('wp_enqueue_script')->never();

        (new FakeManifestAssets())->enqueue_editor_script();
        $this->addToAssertionCount(1);
    }

    public function test_editor_script_hooked_on_block_editor_assets(): void {
        $assets = new FakeManifestAssets();

        Monkey\Actions\expectAdded('enqueue_block_editor_assets')
            ->once()
            ->with(array($assets, 'enqueue_editor_script'));

        $assets->initialize();
        $this->addToAssertionCount(1);
    }

    private function stubThemePaths(): void {
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/t');
        // '/srv/t/dist/...' does not exist, so entry_version() falls back to '1.0.0'.
        Functions\when('get_template_directory')->justReturn('/srv/t');
        Functions\when('wp_style_add_data')->justReturn(true);
    }

    public function test_main_entry_enqueued_as_script_module(): void {
        $this->stubThemePaths();
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/js/main.ts' => array('file' => 'js/main.ABC.js', 'isEntry' => true),
        );

        Functions\expect('wp_enqueue_script_module')->once()
            ->with('stratawp-main', 'https://example.test/t/dist/js/main.ABC.js', array(), null);
        Functions\expect('wp_enqueue_script')->never();
        Functions\expect('wp_register_script_module')->never();

        $assets->enqueue_assets();
        $this->addToAssertionCount(1);
    }

    public function test_main_entry_without_code_loads_only_its_css(): void {
        // Vite writes a 1-byte file for an entry that only imports styles.
        $dir = sys_get_temp_dir() . '/stratawp-empty-entry-' . uniqid();
        mkdir($dir . '/dist/js', 0777, true);
        file_put_contents($dir . '/dist/js/main.ABC.js', "\n");
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/js/main.ts' => array('file' => 'js/main.ABC.js', 'css' => array('css/main.DEF.css')),
        );
        Functions\when('get_template_directory')->justReturn($dir);
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/t');
        Functions\expect('wp_enqueue_script_module')->never();
        Functions\expect('wp_enqueue_style')->once();
        Functions\when('wp_style_add_data')->justReturn(true);

        $assets->enqueue_assets();

        unlink($dir . '/dist/js/main.ABC.js');
        rmdir($dir . '/dist/js');
        rmdir($dir . '/dist');
        rmdir($dir);
        $this->addToAssertionCount(1);
    }

    public function test_main_entry_imports_registered_as_module_dependencies(): void {
        $this->stubThemePaths();
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            '_vendor.V1.js'   => array(
                'file'    => 'js/vendor.V1.js',
                'imports' => array('_wordpress.W1.js'),
                'css'     => array('css/vendor.VC.css'),
            ),
            '_wordpress.W1.js' => array('file' => 'js/wordpress.W1.js'),
            '_shared.S1.js'    => array('file' => 'js/shared.S1.js', 'imports' => array('_wordpress.W1.js')),
            'src/js/main.ts'   => array(
                'file'           => 'js/main.ABC.js',
                'isEntry'        => true,
                'imports'        => array('_vendor.V1.js', '_shared.S1.js', '_missing.js'),
                'dynamicImports' => array('src/js/lazy.ts'),
                'css'            => array('css/main.DEF.css'),
            ),
            'src/js/lazy.ts'   => array('file' => 'js/lazy.L1.js', 'isDynamicEntry' => true),
        );

        $registered = array();
        Functions\when('wp_register_script_module')->alias(
            function (string $id, string $src, array $deps, $version) use (&$registered): void {
                $registered[] = array($id, $src, $deps, $version);
            }
        );
        Functions\expect('wp_enqueue_script_module')->once()->with(
            'stratawp-main',
            'https://example.test/t/dist/js/main.ABC.js',
            array(
                array('id' => 'stratawp-chunk-js/vendor.V1.js'),
                array('id' => 'stratawp-chunk-js/shared.S1.js'),
            ),
            null
        );
        $styles = array();
        Functions\when('wp_enqueue_style')->alias(
            function (string $handle, string $src) use (&$styles): void {
                $styles[$handle] = $src;
            }
        );

        $assets->enqueue_assets();

        // Depth first, each chunk once; the dynamic import is left to Vite's runtime loader.
        // No version: the modulepreload URL must equal the URL the entry imports.
        $this->assertSame(
            array(
                array('stratawp-chunk-js/wordpress.W1.js', 'https://example.test/t/dist/js/wordpress.W1.js', array(), null),
                array(
                    'stratawp-chunk-js/vendor.V1.js',
                    'https://example.test/t/dist/js/vendor.V1.js',
                    array(array('id' => 'stratawp-chunk-js/wordpress.W1.js')),
                    null,
                ),
                array(
                    'stratawp-chunk-js/shared.S1.js',
                    'https://example.test/t/dist/js/shared.S1.js',
                    array(array('id' => 'stratawp-chunk-js/wordpress.W1.js')),
                    null,
                ),
            ),
            $registered
        );
        $this->assertSame(
            array(
                'stratawp-chunk-js/vendor.V1.js-0' => 'https://example.test/t/dist/css/vendor.VC.css',
                'stratawp-main-0'                  => 'https://example.test/t/dist/css/main.DEF.css',
            ),
            $styles
        );
    }

    public function test_main_entry_import_cycle_registers_each_chunk_once(): void {
        $this->stubThemePaths();
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            '_a.js'          => array('file' => 'js/a.js', 'imports' => array('_b.js')),
            '_b.js'          => array('file' => 'js/b.js', 'imports' => array('_a.js')),
            'src/js/main.ts' => array('file' => 'js/main.ABC.js', 'imports' => array('_a.js')),
        );

        Functions\expect('wp_register_script_module')->twice();
        Functions\expect('wp_enqueue_script_module')->once();

        $assets->enqueue_assets();
        $this->addToAssertionCount(1);
    }

    public function test_module_and_chunk_urls_match_the_relative_imports_in_the_built_files(): void {
        $dir = sys_get_temp_dir() . '/stratawp-chunks-' . uniqid();
        mkdir($dir . '/dist/js', 0777, true);
        file_put_contents($dir . '/dist/js/main.ABC.js', "import{n}from\"./shared.S1.js\";console.log(n);\n");
        file_put_contents($dir . '/dist/js/shared.S1.js', "export const n=1;\n");
        // Real files, so entry_version() would have an mtime to append.
        Functions\when('get_template_directory')->justReturn($dir);
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/t');

        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            '_shared.S1.js'  => array('file' => 'js/shared.S1.js'),
            'src/js/main.ts' => array('file' => 'js/main.ABC.js', 'imports' => array('_shared.S1.js')),
        );

        $urls = array();
        $record = function (string $id, string $src, array $deps, $version) use (&$urls): void {
            $urls[$id] = null === $version ? $src : $src . '?ver=' . $version;
        };
        Functions\when('wp_register_script_module')->alias($record);
        Functions\when('wp_enqueue_script_module')->alias($record);

        $assets->enqueue_assets();

        // The browser resolves the entry's import against the entry's URL; a
        // query string on the entry is dropped and none is added to the import.
        preg_match('#from"(\./[^"]+)"#', (string) file_get_contents($dir . '/dist/js/main.ABC.js'), $m);
        $import_url = 'https://example.test/t/dist/js/' . substr($m[1], 2);

        $this->assertSame('https://example.test/t/dist/js/main.ABC.js', $urls['stratawp-main']);
        $this->assertSame($import_url, $urls['stratawp-chunk-js/shared.S1.js']);
    }

    public function test_css_urls_follow_content_not_build_time(): void {
        $dir = sys_get_temp_dir() . '/stratawp-css-ver-' . uniqid();
        mkdir($dir . '/dist/js', 0777, true);
        mkdir($dir . '/dist/css', 0777, true);
        file_put_contents($dir . '/dist/js/main.ABC.js', "console.log(1);\n");
        file_put_contents($dir . '/dist/css/main.DEF.css', "body{margin:0}\n");
        Functions\when('get_template_directory')->justReturn($dir);
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/t');
        Functions\when('wp_register_script_module')->justReturn(true);
        Functions\when('wp_enqueue_script_module')->justReturn(true);
        Functions\when('wp_style_add_data')->justReturn(true);

        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/js/main.ts' => array('file' => 'js/main.ABC.js', 'css' => array('css/main.DEF.css')),
        );

        $urls = array();
        Functions\when('wp_enqueue_style')->alias(
            function (string $handle, string $src, array $deps, $version) use (&$urls): void {
                $urls[] = $src . '?ver=' . $version;
            }
        );

        $builds = 0;
        $build = function (string $js, string $css) use ($dir, $assets, &$builds): void {
            // Every build rewrites the files, so their modification times change.
            \StrataWP\AssetVersion::reset();
            file_put_contents($dir . '/dist/js/main.ABC.js', $js);
            file_put_contents($dir . '/dist/css/main.DEF.css', $css);
            touch($dir . '/dist/js/main.ABC.js', time() + ++$builds);
            touch($dir . '/dist/css/main.DEF.css', time() + $builds);
            $assets->enqueue_assets();
        };

        $build("console.log(1);\n", "body{margin:0}\n");
        $build("console.log(2);\n", "body{margin:0}\n");
        $build("console.log(2);\n", "body{margin:1px}\n");
        \StrataWP\AssetVersion::reset();

        $this->assertCount(3, $urls);
        // Same stylesheet, even though the entry script changed: same URL.
        $this->assertSame($urls[0], $urls[1]);
        // Changed stylesheet: new URL.
        $this->assertNotSame($urls[1], $urls[2]);
        $this->assertSame(
            'https://example.test/t/dist/css/main.DEF.css?ver=' . substr(hash('sha256', "body{margin:1px}\n"), 0, 12),
            $urls[2]
        );
    }

    public function test_manifest_dependencies_key_is_ignored_for_modules(): void {
        $this->stubThemePaths();
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/js/main.ts' => array('file' => 'js/main.ABC.js', 'dependencies' => array('wp-element')),
        );

        Functions\expect('wp_enqueue_script')->never();
        Functions\expect('wp_enqueue_script_module')->once()
            ->with('stratawp-main', 'https://example.test/t/dist/js/main.ABC.js', array(), null);

        $assets->enqueue_assets();
        $this->addToAssertionCount(1);
    }

    /**
     * A theme directory whose dist/hot holds $hot (no file when null).
     */
    private function themeWithHotFile(?string $hot): string {
        $dir = sys_get_temp_dir() . '/stratawp-hot-' . uniqid();
        mkdir($dir . '/dist', 0777, true);
        if (null !== $hot) {
            file_put_contents($dir . '/dist/hot', $hot);
        }
        Functions\when('get_template_directory')->justReturn($dir);
        Functions\when('get_template_directory_uri')->justReturn('https://example.test/t');
        Functions\when('wp_style_add_data')->justReturn(true);
        return $dir;
    }

    private function builtMainManifest(): FakeManifestAssets {
        $assets = new FakeManifestAssets();
        $assets->fakeManifest = array(
            'src/js/main.ts'   => array('file' => 'js/main.ABC.js', 'css' => array('css/main.DEF.css')),
            'src/css/main.css' => array('file' => 'css/styles.GHI.css'),
        );
        return $assets;
    }

    public function test_dev_server_from_hot_file_replaces_built_entries_in_local(): void {
        $this->themeWithHotFile("http://localhost:3000/\n");
        Functions\when('wp_get_environment_type')->justReturn('local');
        $assets = $this->builtMainManifest();

        Functions\expect('wp_enqueue_script_module')->once()
            ->with('stratawp-vite-client', 'http://localhost:3000/@vite/client', array(), null);
        Functions\expect('wp_enqueue_script_module')->once()
            ->with('stratawp-main', 'http://localhost:3000/src/js/main.ts', array(array('id' => 'stratawp-vite-client')), null);
        // No built entry script, entry CSS (stratawp-main-0) or CSS entry (stratawp-styles).
        Functions\expect('wp_enqueue_style')->never();
        Functions\expect('wp_enqueue_script')->never();
        Functions\expect('wp_register_script_module')->never();

        $assets->enqueue_assets();
        $this->assertSame('http://localhost:3000', $assets->dev_server_url());
    }

    public function test_hot_file_ignored_outside_local_environment(): void {
        $this->themeWithHotFile('http://localhost:3000');
        Functions\when('wp_get_environment_type')->justReturn('production');
        $assets = $this->builtMainManifest();

        Functions\expect('wp_enqueue_script_module')->once()
            ->with('stratawp-main', \Mockery::pattern('#/dist/js/main\.ABC\.js$#'), array(), null);
        Functions\expect('wp_enqueue_style')->twice();
        Functions\when('wp_enqueue_script')->justReturn(null);
        Functions\when('wp_script_add_data')->justReturn(true);

        $assets->enqueue_assets();
        $this->assertNull($assets->dev_server_url());
    }

    public function test_no_hot_file_means_built_assets_in_local(): void {
        $this->themeWithHotFile(null);
        Functions\when('wp_get_environment_type')->justReturn('local');

        $this->assertNull($this->builtMainManifest()->dev_server_url());
    }

    public function test_hot_file_without_an_http_url_is_ignored(): void {
        $this->themeWithHotFile("javascript:alert(1)\n");
        Functions\when('wp_get_environment_type')->justReturn('local');

        $this->assertNull($this->builtMainManifest()->dev_server_url());
    }

    public function test_hot_file_keeps_a_docker_host_url(): void {
        $this->themeWithHotFile('https://theme.test:5173');
        Functions\when('wp_get_environment_type')->justReturn('local');

        $this->assertSame('https://theme.test:5173', $this->builtMainManifest()->dev_server_url());
    }

    public function test_font_preconnect_filter_is_added_on_initialize(): void {
        $assets = new Assets();
        \Brain\Monkey\Filters\expectAdded('stratawp_preconnect_hints')->once()->with(array($assets, 'add_font_preconnect_hints'));

        $assets->initialize();
        $this->addToAssertionCount(1);
    }

    public function test_font_preconnect_hints_cover_fonts_added_after_initialize(): void {
        $assets = new Assets();
        $assets->initialize();

        // Before any font is set, the hints are left alone.
        $this->assertSame(array('https://example.com'), $assets->add_font_preconnect_hints(array('https://example.com')));

        // A font added after initialize() still gets its hints when wp_head runs the filter.
        $assets->add_google_font('Inter:wght@400;700');
        $hints = $assets->add_font_preconnect_hints(array());

        $this->assertSame(
            array(
                'https://fonts.googleapis.com',
                array('href' => 'https://fonts.gstatic.com', 'crossorigin' => true),
            ),
            $hints
        );
    }
}
