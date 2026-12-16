<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Filters;
use Brain\Monkey\Functions;
use Mockery;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\Fonts;
use StrataWP\Components\Fonts\GoogleFonts;

final class FontsTest extends TestCase {

    /** A css2 response with two faces of one family: Latin-Ext, then Latin. */
    private const CSS2_FIXTURE = <<<'CSS'
/* latin-ext */
@font-face {
  font-family: 'Playfair Display';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/playfairdisplay/v37/latin-ext.woff2) format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+1E00-1E9F;
}
/* latin */
@font-face {
  font-family: 'Playfair Display';
  font-style: italic;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/playfairdisplay/v37/latin.woff2) format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+2000-206F;
}
CSS;

    /** @var string[] */
    private array $tempDirs = array();

    protected function setUp(): void {
        parent::setUp();
        Monkey\setUp();
        Functions\when('sanitize_title')->alias(
            static fn (string $title): string => trim((string) preg_replace('/[^a-z0-9]+/', '-', strtolower($title)), '-')
        );
        Functions\when('get_transient')->justReturn(false);
        // No child theme unless a test sets one up with stubChildTheme().
        Functions\when('get_template_directory')->justReturn('/nonexistent/theme');
        Functions\when('get_stylesheet_directory')->justReturn('/nonexistent/theme');
        Functions\when('wp_json_file_decode')->alias(
            static function (string $file, array $options = array()) {
                return is_readable($file) ? json_decode((string) file_get_contents($file), !empty($options['associative'])) : null;
            }
        );
    }

    protected function tearDown(): void {
        foreach ($this->tempDirs as $dir) {
            $this->removeDir($dir);
        }
        $this->tempDirs = array();
        Monkey\tearDown();
        parent::tearDown();
    }

    /**
     * @param array<string, mixed> $options Option name => value; anything else falls back to the default.
     */
    private function mock_options(array $options): void {
        Functions\when('get_option')->alias(
            static function (string $name, $default_value = false) use ($options) {
                return $options[$name] ?? $default_value;
            }
        );
    }

    public function test_mode_defaults_to_disabled_when_never_saved(): void {
        // A fresh scaffold must not phone Google or override theme.json
        // fonts until typography is explicitly configured (issue #28).
        $this->mock_options(array());

        $this->assertSame(Fonts::MODE_DISABLED, (new Fonts())->get_font_loading_mode());
    }

    public function test_explicitly_saved_google_api_mode_is_honored(): void {
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));

        $this->assertSame(Fonts::MODE_GOOGLE_API, (new Fonts())->get_font_loading_mode());
    }

    public function test_initialize_on_fresh_install_registers_no_frontend_hooks(): void {
        $this->mock_options(array());

        Filters\expectAdded('wp_theme_json_data_theme')->never();
        Actions\expectAdded('enqueue_block_assets')->never();
        Actions\expectAdded('wp_enqueue_scripts')->never();
        Actions\expectAdded('wp_head')->never();
        // The admin UI must stay registered so the feature can be enabled.
        Actions\expectAdded('admin_menu')->once();
        Actions\expectAdded('admin_init')->once();
        Actions\expectAdded('admin_enqueue_scripts')->once();
        // Saving the settings resolves the Google faces, even from disabled.
        Actions\expectAdded('update_option_stratawp_font_pairing')->once();
        Actions\expectAdded('add_option_stratawp_font_loading_mode')->once();

        (new Fonts())->initialize();
        $this->addToAssertionCount(1);
    }

    public function test_google_api_mode_filters_theme_json_and_falls_back_to_the_stylesheet_until_resolved(): void {
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));

        Filters\expectAdded('wp_theme_json_data_theme')->once();
        Actions\expectAdded('enqueue_block_assets')->once();
        Actions\expectAdded('wp_head')->never();
        Actions\expectAdded('wp_enqueue_scripts')->never();

        (new Fonts())->initialize();
        $this->addToAssertionCount(1);
    }

    public function test_google_api_mode_drops_the_stylesheet_once_the_faces_match_the_url(): void {
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));
        $url = (new Fonts())->get_google_fonts_url();
        $this->mock_options(
            array(
                'stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API,
                'stratawp_google_font_faces' => array('url' => $url, 'faces' => array()),
            )
        );

        Filters\expectAdded('wp_theme_json_data_theme')->once();
        Actions\expectAdded('enqueue_block_assets')->never();

        (new Fonts())->initialize();
        $this->addToAssertionCount(1);
    }

    public function test_self_hosted_mode_filters_theme_json_without_remote_requests(): void {
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_SELF_HOSTED));
        Functions\expect('wp_remote_get')->never();
        Functions\when('get_theme_file_path')->alias(static fn (string $file): string => '/nonexistent/' . $file);

        Filters\expectAdded('wp_theme_json_data_theme')->once();
        Actions\expectAdded('enqueue_block_assets')->never();
        Actions\expectAdded('wp_head')->never();

        $fonts = new Fonts();
        $fonts->initialize();
        $fonts->filter_theme_json(new \WP_Theme_JSON_Data(array('version' => 3)));
        $this->addToAssertionCount(1);
    }

    public function test_initialize_in_explicitly_disabled_mode_keeps_admin_ui(): void {
        // MODE_DISABLED used to bail before registering the settings page,
        // making it impossible to re-enable the feature from the admin.
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_DISABLED));

        Filters\expectAdded('wp_theme_json_data_theme')->never();
        Actions\expectAdded('enqueue_block_assets')->never();
        Actions\expectAdded('admin_menu')->once();

        (new Fonts())->initialize();
        $this->addToAssertionCount(1);
    }

    public function test_filter_keeps_theme_families_and_adds_heading_and_body(): void {
        $update = $this->filter(
            array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API),
            array(
                'version'  => 3,
                'settings' => array(
                    'typography' => array(
                        'fontFamilies' => array(
                            array('slug' => 'system-font', 'name' => 'System', 'fontFamily' => 'system-ui, sans-serif'),
                            // A stale entry from an earlier pass is replaced, not duplicated.
                            array('slug' => 'stratawp-body', 'name' => 'Old', 'fontFamily' => 'serif'),
                        ),
                    ),
                ),
            )
        );

        $families = $update['settings']['typography']['fontFamilies'];
        $this->assertSame(array('system-font', 'stratawp-heading', 'stratawp-body'), array_column($families, 'slug'));
        $this->assertSame("'Playfair Display', serif", $families[1]['fontFamily']);
        $this->assertSame("'Source Sans Pro', sans-serif", $families[2]['fontFamily']);
        $this->assertSame(3, $update['version']);
        $this->assertSame('var:preset|font-family|stratawp-body', $update['styles']['typography']['fontFamily']);
        $this->assertSame(
            'var:preset|font-family|stratawp-heading',
            $update['styles']['elements']['heading']['typography']['fontFamily']
        );
    }

    public function test_child_theme_keeps_the_parent_families_and_css(): void {
        // WordPress filters only the child's theme.json and merges the parent
        // under it afterwards, so a theme-origin family list or styles.css in
        // the update would replace the parent's. The parent's come along.
        $this->stubChildTheme(
            array(
                'version'  => 3,
                'settings' => array(
                    'typography' => array(
                        'fontFamilies' => array(
                            array('slug' => 'system-font', 'name' => 'System', 'fontFamily' => 'system-ui, sans-serif'),
                        ),
                    ),
                ),
                'styles'   => array('css' => '.parent-rule{color:red}'),
            )
        );

        $update = $this->filter(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));

        $this->assertSame(
            array('system-font', 'stratawp-heading', 'stratawp-body'),
            array_column($update['settings']['typography']['fontFamilies'], 'slug')
        );
        $this->assertStringStartsWith('.parent-rule{color:red}', $update['styles']['css']);
    }

    public function test_child_theme_families_and_css_replace_the_parent_ones(): void {
        $this->stubChildTheme(
            array(
                'version'  => 3,
                'settings' => array(
                    'typography' => array(
                        'fontFamilies' => array(
                            array('slug' => 'system-font', 'name' => 'System', 'fontFamily' => 'system-ui, sans-serif'),
                        ),
                    ),
                ),
                'styles'   => array('css' => '.parent-rule{color:red}'),
            )
        );

        $update = $this->filter(
            array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API),
            array(
                'version'  => 3,
                'settings' => array(
                    'typography' => array(
                        'fontFamilies' => array(
                            array('slug' => 'child-serif', 'name' => 'Child', 'fontFamily' => 'Georgia, serif'),
                        ),
                    ),
                ),
                'styles'   => array('css' => '.child-rule{color:blue}'),
            )
        );

        $this->assertSame(
            array('child-serif', 'stratawp-heading', 'stratawp-body'),
            array_column($update['settings']['typography']['fontFamilies'], 'slug')
        );
        $this->assertStringStartsWith('.child-rule{color:blue}', $update['styles']['css']);
        $this->assertStringNotContainsString('.parent-rule', $update['styles']['css']);
    }

    public function test_filter_accepts_a_compatible_data_object(): void {
        // A plugin can apply the same filter with its own data class (not a
        // WP_Theme_JSON_Data subclass); the filter must not reject it.
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));
        Functions\when('get_theme_file_path')->alias(static fn (string $file): string => '/nonexistent/' . $file);
        $data = new class () {
            /** @var list<array<string, mixed>> */
            public array $updates = array();

            /** @return array<string, mixed> */
            public function get_data(): array {
                return array('version' => 3);
            }

            /** @param array<string, mixed> $new_data */
            public function update_with(array $new_data): self {
                $this->updates[] = $new_data;
                return $this;
            }
        };

        $this->assertSame($data, (new Fonts())->filter_theme_json($data));
        $this->assertCount(1, $data->updates);
    }

    public function test_system_body_font_is_not_quoted(): void {
        $update = $this->filter(
            array(
                'stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API,
                'stratawp_font_pairing'      => 'inter-system',
            )
        );

        $body = $this->family($update, 'stratawp-body');
        $this->assertStringStartsWith('-apple-system', $body['fontFamily']);
        $this->assertArrayNotHasKey('fontFace', $body);
    }

    public function test_google_faces_use_stored_google_urls(): void {
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));
        $url   = (new Fonts())->get_google_fonts_url();
        $faces = Fonts::parse_font_faces(self::CSS2_FIXTURE);

        $update = $this->filter(
            array(
                'stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API,
                'stratawp_google_font_faces' => array('url' => $url, 'faces' => $faces),
            )
        );

        $heading = $this->family($update, 'stratawp-heading');
        $this->assertStringStartsWith('https://fonts.gstatic.com/', $heading['fontFace'][0]['src'][0]);
        $this->assertCount(2, $heading['fontFace']);
    }

    public function test_google_faces_for_an_older_url_are_ignored(): void {
        $update = $this->filter(
            array(
                'stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API,
                'stratawp_google_font_faces' => array(
                    'url'   => 'https://fonts.googleapis.com/css2?family=Old',
                    'faces' => Fonts::parse_font_faces(self::CSS2_FIXTURE),
                ),
            )
        );

        $this->assertArrayNotHasKey('fontFace', $this->family($update, 'stratawp-heading'));
    }

    public function test_parse_font_faces_reads_family_weight_style_src_and_range(): void {
        $faces = Fonts::parse_font_faces(self::CSS2_FIXTURE);

        $this->assertSame(array('Playfair Display'), array_keys($faces));
        $this->assertSame(
            array(
                array(
                    'fontFamily'   => 'Playfair Display',
                    'fontStyle'    => 'normal',
                    'fontWeight'   => '700',
                    'src'          => array('https://fonts.gstatic.com/s/playfairdisplay/v37/latin-ext.woff2'),
                    'unicodeRange' => 'U+0100-02BA, U+02BD-02C5, U+1E00-1E9F',
                    'fontDisplay'  => 'swap',
                ),
                array(
                    'fontFamily'   => 'Playfair Display',
                    'fontStyle'    => 'italic',
                    'fontWeight'   => '400',
                    'src'          => array('https://fonts.gstatic.com/s/playfairdisplay/v37/latin.woff2'),
                    'unicodeRange' => 'U+0000-00FF, U+0131, U+2000-206F',
                    'fontDisplay'  => 'swap',
                ),
            ),
            $faces['Playfair Display']
        );
    }

    public function test_resolution_stores_the_parsed_faces_for_the_current_url(): void {
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));
        $fonts = new Fonts();
        $url   = $fonts->get_google_fonts_url();

        Functions\expect('wp_remote_get')
            ->once()
            ->with($url, Mockery::on(static fn (array $args): bool => str_contains($args['user-agent'], 'Chrome/')))
            ->andReturn(array('body' => self::CSS2_FIXTURE));
        Functions\when('is_wp_error')->justReturn(false);
        Functions\when('wp_remote_retrieve_response_code')->justReturn(200);
        Functions\when('wp_remote_retrieve_body')->alias(static fn (array $response): string => $response['body']);
        Functions\expect('update_option')
            ->once()
            ->with(
                'stratawp_google_font_faces',
                array('url' => $url, 'faces' => Fonts::parse_font_faces(self::CSS2_FIXTURE)),
                false
            );

        $fonts->resolve_google_font_faces();
        $this->addToAssertionCount(1);
    }

    public function test_resolution_failure_stores_nothing_and_keeps_the_stylesheet_fallback(): void {
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));
        $error = Mockery::mock('WP_Error');
        Functions\when('wp_remote_get')->justReturn($error);
        Functions\when('is_wp_error')->alias(static fn ($thing): bool => $thing instanceof \WP_Error);
        Functions\expect('update_option')->never();

        $fonts = new Fonts();
        $fonts->resolve_google_font_faces();

        // Nothing stored, so the stylesheet stays enqueued in both places.
        Actions\expectAdded('enqueue_block_assets')->once();
        $fonts->initialize();
        $this->addToAssertionCount(1);
    }

    public function test_resolution_is_queued_once_per_request(): void {
        $this->mock_options(array());
        $fonts = new Fonts();

        Actions\expectAdded('shutdown')->once()->with(array($fonts, 'resolve_google_font_faces'));

        $fonts->queue_google_font_resolution();
        $fonts->queue_google_font_resolution();
        $this->addToAssertionCount(1);
    }

    public function test_self_hosted_faces_come_from_theme_font_files(): void {
        $theme = $this->makeTheme(array('playfair-display-700.woff2'));
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_SELF_HOSTED));
        $this->stubThemeFiles($theme, $theme);

        $faces = (new Fonts())->get_self_hosted_faces('Playfair Display', array(400, 700));

        $this->assertSame(
            array(
                array(
                    'fontFamily'  => 'Playfair Display',
                    'fontStyle'   => 'normal',
                    'fontWeight'  => '700',
                    'src'         => array('file:./assets/fonts/playfair-display-700.woff2'),
                    'fontDisplay' => 'swap',
                ),
            ),
            $faces
        );
    }

    public function test_variable_font_file_spans_the_weights(): void {
        $theme = $this->makeTheme(array('source-sans-pro.woff2'));
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_SELF_HOSTED));
        $this->stubThemeFiles($theme, $theme);

        $faces = (new Fonts())->get_self_hosted_faces('Source Sans Pro', array(300, 400, 700));

        $this->assertCount(1, $faces);
        $this->assertSame('300 700', $faces[0]['fontWeight']);
        $this->assertSame(array('file:./assets/fonts/source-sans-pro.woff2'), $faces[0]['src']);
    }

    public function test_no_font_files_gives_the_family_alone(): void {
        $update = $this->filter(
            array('stratawp_font_loading_mode' => Fonts::MODE_SELF_HOSTED),
            array('version' => 3),
            static fn (string $file): string => '/nonexistent/' . $file
        );

        $heading = $this->family($update, 'stratawp-heading');
        $this->assertSame("'Playfair Display', serif", $heading['fontFamily']);
        $this->assertArrayNotHasKey('fontFace', $heading);
    }

    public function test_self_hosted_faces_reach_theme_json_and_can_be_filtered(): void {
        $theme = $this->makeTheme(array('playfair-display-700.woff2'));
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_SELF_HOSTED));
        $this->stubThemeFiles($theme, $theme);
        Filters\expectApplied('stratawp_font_faces')
            ->with(Mockery::type('array'), Mockery::type('string'), Fonts::MODE_SELF_HOSTED)
            ->twice()
            ->andReturnFirstArg();

        $data = new \WP_Theme_JSON_Data(array('version' => 3));
        (new Fonts())->filter_theme_json($data);

        $heading = $this->family($data->updates[0], 'stratawp-heading');
        $this->assertSame('file:./assets/fonts/playfair-display-700.woff2', $heading['fontFace'][0]['src'][0]);
    }

    public function test_child_theme_font_files_win(): void {
        $parent = $this->makeTheme(array('playfair-display-700.woff2'));
        $child  = $this->makeTheme(array('playfair-display-700.woff2', 'playfair-display-700-italic.woff2'));
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_SELF_HOSTED));
        $resolved = $this->stubThemeFiles($parent, $child);

        $faces = (new Fonts())->get_self_hosted_faces('Playfair Display', array(700));

        // One face per file, not one per theme, and the child-only italic is found.
        $this->assertSame(array('normal', 'italic'), array_column($faces, 'fontStyle'));
        $this->assertContains($child . '/assets/fonts/playfair-display-700.woff2', $resolved->paths);
        $this->assertNotContains($parent . '/assets/fonts/playfair-display-700.woff2', $resolved->paths);
    }

    public function test_base_size_and_line_height_apply_only_when_saved(): void {
        $unsaved = $this->filter(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));
        $this->assertArrayNotHasKey('fontSize', $unsaved['styles']['typography']);
        $this->assertArrayNotHasKey('lineHeight', $unsaved['styles']['typography']);

        $saved = $this->filter(
            array(
                'stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API,
                'stratawp_base_font_size'    => 18,
                'stratawp_line_height'       => '1.7',
            )
        );
        $this->assertSame('18px', $saved['styles']['typography']['fontSize']);
        $this->assertSame('1.7', $saved['styles']['typography']['lineHeight']);
    }

    public function test_registered_setting_defaults_do_not_count_as_saved(): void {
        // In admin requests register_setting() makes get_option() without an
        // explicit default return the registered default (16, '1.6'). The
        // editor must not get a size the front end never sees.
        $registered = array(
            'stratawp_base_font_size' => 16,
            'stratawp_line_height'    => '1.6',
        );
        Functions\when('get_option')->alias(
            static function (string $name, $default_value = false) use ($registered) {
                if ('stratawp_font_loading_mode' === $name) {
                    return Fonts::MODE_GOOGLE_API;
                }
                return func_num_args() > 1 ? $default_value : ($registered[$name] ?? false);
            }
        );
        Functions\when('get_theme_file_path')->alias(static fn (string $file): string => '/nonexistent/' . $file);

        $data = new \WP_Theme_JSON_Data(array('version' => 3));
        (new Fonts())->filter_theme_json($data);

        $this->assertArrayNotHasKey('fontSize', $data->updates[0]['styles']['typography']);
        $this->assertArrayNotHasKey('lineHeight', $data->updates[0]['styles']['typography']);
    }

    public function test_compat_variables_append_to_existing_theme_css(): void {
        $update = $this->filter(
            array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API),
            array(
                'version' => 3,
                'styles'  => array('css' => '.theme-rule{color:red}'),
            )
        );

        $css = $update['styles']['css'];
        $this->assertStringStartsWith('.theme-rule{color:red}', $css);
        $this->assertStringContainsString('--font-body:var(--wp--preset--font-family--stratawp-body)', $css);
        $this->assertStringContainsString('--font-heading:var(--wp--preset--font-family--stratawp-heading)', $css);
    }

    public function test_sanitize_falls_back_to_disabled_for_invalid_input(): void {
        $this->mock_options(array());

        $this->assertSame(Fonts::MODE_DISABLED, (new Fonts())->sanitize_font_loading_mode('garbage'));
    }

    public function test_google_fonts_api_key_is_url_encoded(): void {
        Filters\expectApplied('stratawp_google_fonts_api_key')->once()->andReturn('a&b c/d');
        Functions\expect('wp_remote_get')
            ->once()
            ->with('https://www.googleapis.com/webfonts/v1/webfonts?key=a%26b%20c%2Fd&sort=popularity', Mockery::type('array'))
            ->andReturn(new \WP_Error());
        Functions\when('is_wp_error')->alias(static fn ($thing): bool => $thing instanceof \WP_Error);

        $fonts = (new GoogleFonts())->fetch_google_fonts_from_api();

        // The request failed, so the curated fallback list is used.
        $this->assertArrayHasKey('Inter', $fonts);
    }

    public function test_admin_page_renders_the_settings_form_from_the_view(): void {
        $this->mock_options(array('stratawp_font_loading_mode' => Fonts::MODE_GOOGLE_API));
        Functions\stubEscapeFunctions();
        Functions\stubTranslationFunctions();
        // The cached Google font list, so the page makes no request.
        Functions\when('get_transient')->justReturn(
            array('Inter' => array('category' => 'sans-serif', 'variants' => array('regular'), 'subsets' => array('latin')))
        );
        Functions\when('current_user_can')->justReturn(true);
        Functions\when('get_admin_page_title')->justReturn('StrataWP Typography');
        Functions\when('settings_fields')->justReturn(null);
        Functions\when('do_settings_sections')->justReturn(null);
        Functions\when('submit_button')->justReturn(null);
        // Like WordPress, checked() and selected() print the attribute.
        foreach (array('checked', 'selected') as $helper) {
            Functions\when($helper)->alias(
                static function ($a, $b = true) use ($helper): void {
                    echo $a == $b ? " {$helper}='{$helper}'" : '';
                }
            );
        }

        ob_start();
        try {
            (new Fonts())->render_admin_page();
        } finally {
            $html = (string) ob_get_clean();
        }

        $this->assertStringContainsString('<form method="post" action="options.php">', $html);
        $this->assertStringContainsString('value="google-api"  checked=\'checked\'', $html);
        $this->assertStringContainsString('<option value="playfair-source"  selected=\'selected\'>', $html);
        $this->assertStringContainsString('id="font-selection-section" style="display: block;"', $html);
        $this->assertStringContainsString('<option value="Inter"', $html);
        // Each font list gets a filter input, shown by the page script.
        $this->assertStringContainsString('<input type="search" id="stratawp_custom_heading_font_filter" class="stratawp-font-filter" aria-controls="stratawp_custom_heading_font"', $html);
        $this->assertStringContainsString('<input type="search" id="stratawp_custom_body_font_filter" class="stratawp-font-filter" aria-controls="stratawp_custom_body_font"', $html);
        // The page script is enqueued, not printed with the markup.
        $this->assertStringNotContainsString('<script', $html);
    }

    public function test_admin_assets_are_inline_on_source_less_handles(): void {
        $this->mock_options(array());
        Functions\when('wp_enqueue_style')->justReturn(null);
        Functions\when('wp_enqueue_script')->justReturn(null);
        Functions\when('wp_json_encode')->alias(static fn ($data): string => (string) json_encode($data));
        Functions\expect('wp_register_style')->once()->with('stratawp-typography-admin', false);
        Functions\expect('wp_register_script')->once()->with('stratawp-typography-admin', false, array('jquery'), null, true);
        Functions\expect('wp_add_inline_style')
            ->once()
            ->with('stratawp-typography-admin', Mockery::on(static fn (string $css): bool => str_contains($css, '.font-preview-heading {')));

        $scripts = array();
        Functions\when('wp_add_inline_script')->alias(
            static function (string $handle, string $code, string $position = 'after') use (&$scripts): bool {
                $scripts[] = array($handle, $position, $code);
                return true;
            }
        );

        (new Fonts())->enqueue_admin_styles('settings_page_stratawp-typography');

        $this->assertCount(2, $scripts);
        [$data, $script] = $scripts;
        $this->assertSame(array('stratawp-typography-admin', 'before'), array($data[0], $data[1]));
        $this->assertStringStartsWith('window.stratawpTypography = {"pairings":{"playfair-source":', $data[2]);
        $this->assertStringContainsString('"googleApiMode":"google-api"', $data[2]);
        $this->assertSame(array('stratawp-typography-admin', 'after'), array($script[0], $script[1]));
        $this->assertStringContainsString('if (mode === settings.googleApiMode) {', $script[2]);
        $this->assertStringContainsString('$(".stratawp-font-filter").each(function() {', $script[2]);
        $this->assertStringNotContainsString('select2', $script[2]);
        $this->assertStringContainsString('} )( window.stratawpTypography );', $script[2]);
    }

    public function test_admin_page_loads_no_third_party_script_or_style(): void {
        $this->mock_options(array());
        Functions\when('wp_json_encode')->alias(static fn ($data): string => (string) json_encode($data));
        Functions\when('wp_add_inline_style')->justReturn(true);
        Functions\when('wp_add_inline_script')->justReturn(true);

        $urls = array();
        $record = static function (string $handle, $src = '') use (&$urls): void {
            if (is_string($src) && '' !== $src) {
                $urls[$handle] = $src;
            }
        };
        foreach (array('wp_enqueue_style', 'wp_enqueue_script', 'wp_register_style', 'wp_register_script') as $function) {
            Functions\when($function)->alias($record);
        }

        (new Fonts())->enqueue_admin_styles('settings_page_stratawp-typography');

        // Only the Google Fonts preview stylesheet has a URL: no script loads from
        // anywhere, and Select2 is gone.
        $this->assertSame(array('stratawp-google-fonts-preview'), array_keys($urls));
        $this->assertStringStartsWith('https://fonts.googleapis.com/css2?family=', $urls['stratawp-google-fonts-preview']);
    }

    public function test_admin_assets_load_only_on_the_typography_page(): void {
        Functions\expect('wp_enqueue_style')->never();
        Functions\expect('wp_enqueue_script')->never();

        (new Fonts())->enqueue_admin_styles('index.php');
        $this->addToAssertionCount(1);
    }

    /**
     * Runs filter_theme_json with the given options and theme data, and
     * returns the array it merged.
     *
     * @param array<string, mixed>       $options
     * @param array<string, mixed>       $theme_data
     * @param (callable(string):string)|null $theme_file_path
     * @return array<string, mixed>
     */
    private function filter(array $options, array $theme_data = array('version' => 3), ?callable $theme_file_path = null): array {
        $this->mock_options($options);
        Functions\when('get_theme_file_path')->alias(
            $theme_file_path ?? static fn (string $file): string => '/nonexistent/' . $file
        );

        $data   = new \WP_Theme_JSON_Data($theme_data);
        $result = (new Fonts())->filter_theme_json($data);

        $this->assertSame($data, $result);
        $this->assertCount(1, $data->updates);
        return $data->updates[0];
    }

    /**
     * @param array<string, mixed> $update
     * @return array<string, mixed>
     */
    private function family(array $update, string $slug): array {
        foreach ($update['settings']['typography']['fontFamilies'] as $family) {
            if ($family['slug'] === $slug) {
                return $family;
            }
        }
        $this->fail("No {$slug} font family");
    }

    /**
     * @param string[] $files Font file names to create in assets/fonts.
     */
    private function makeTheme(array $files): string {
        $dir = sys_get_temp_dir() . '/stratawp-fonts-' . uniqid('', true);
        mkdir($dir . '/assets/fonts', 0777, true);
        foreach ($files as $file) {
            file_put_contents($dir . '/assets/fonts/' . $file, 'woff2');
        }
        $this->tempDirs[] = $dir;
        return $dir;
    }

    /**
     * Stubs get_theme_file_path() the way WordPress resolves it: the child
     * theme's file when it exists, else the parent's. Returns a recorder of
     * every path it handed out.
     */
    private function stubThemeFiles(string $parent, string $child): object {
        $resolved = new class () {
            /** @var string[] */
            public array $paths = array();
        };
        Functions\when('get_theme_file_path')->alias(
            static function (string $file = '') use ($parent, $child, $resolved): string {
                $path              = file_exists($child . '/' . $file) ? $child . '/' . $file : $parent . '/' . $file;
                $resolved->paths[] = $path;
                return $path;
            }
        );
        return $resolved;
    }

    /**
     * Makes a child theme active whose parent's theme.json is $parent_json.
     *
     * @param array<string, mixed> $parent_json
     */
    private function stubChildTheme(array $parent_json): void {
        $parent = $this->makeTheme(array());
        $child  = $this->makeTheme(array());
        file_put_contents($parent . '/theme.json', (string) json_encode($parent_json));
        Functions\when('get_template_directory')->justReturn($parent);
        Functions\when('get_stylesheet_directory')->justReturn($child);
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
