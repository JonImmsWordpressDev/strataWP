<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Actions;
use Brain\Monkey\Filters;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use StrataWP\Components\Updates;

final class ExposedUpdates extends Updates {
    public function callFindZipAsset(array $assets): ?string {
        return $this->find_zip_asset($assets);
    }
}

final class FakeUpdatesTheme {
    public function __construct(private array $headers) {}

    public function get(string $key): string {
        return $this->headers[$key] ?? '';
    }
}

final class UpdatesTest extends TestCase {

    protected function setUp(): void {
        parent::setUp();
        Monkey\setUp();
    }

    protected function tearDown(): void {
        Monkey\tearDown();
        parent::tearDown();
    }

    public function test_get_slug_returns_updates(): void {
        $this->assertSame('updates', (new Updates('owner/repo'))->get_slug());
    }

    public function test_initialize_with_empty_repository_registers_no_hooks(): void {
        Filters\expectAdded('pre_set_site_transient_update_themes')->never();
        Actions\expectAdded('admin_notices')->never();

        (new Updates(''))->initialize();
    }

    public function test_initialize_registers_update_hooks_when_repo_set(): void {
        Filters\expectAdded('pre_set_site_transient_update_themes')->once();
        Filters\expectAdded('themes_api')->once();
        Actions\expectAdded('admin_notices')->once();
        Filters\expectAdded('upgrader_pre_download')->once();

        (new Updates('owner/repo'))->initialize();
    }

    public function test_find_zip_asset_prefers_configured_asset_name(): void {
        $updates = new ExposedUpdates('owner/repo', 'my-theme.zip');
        $assets = [
            ['name' => 'other.zip', 'url' => 'https://api/other'],
            ['name' => 'my-theme.zip', 'url' => 'https://api/wanted'],
        ];
        $this->assertSame('https://api/wanted', $updates->callFindZipAsset($assets));
    }

    public function test_find_zip_asset_falls_back_to_any_zip(): void {
        $updates = new ExposedUpdates('owner/repo');
        $assets = [
            ['name' => 'notes.txt', 'url' => 'https://api/txt'],
            ['name' => 'build.zip', 'url' => 'https://api/zip'],
        ];
        $this->assertSame('https://api/zip', $updates->callFindZipAsset($assets));
    }

    public function test_find_zip_asset_returns_null_when_no_zip_present(): void {
        $updates = new ExposedUpdates('owner/repo');
        $assets = [['name' => 'notes.txt', 'url' => 'https://api/txt']];
        $this->assertNull($updates->callFindZipAsset($assets));
    }

    public function test_find_zip_asset_returns_null_for_empty_assets(): void {
        $updates = new ExposedUpdates('owner/repo');
        $this->assertNull($updates->callFindZipAsset([]));
    }

    /**
     * Child theme `my-child` 1.0.0 active on parent `strata-basic`, latest release 1.2.0.
     */
    private function stubChildThemeActive(string $parentVersion): void {
        Functions\when('get_template')->justReturn('strata-basic');
        Functions\when('get_stylesheet')->justReturn('my-child');
        Functions\when('wp_get_theme')->alias(
            static fn($stylesheet = null) => new FakeUpdatesTheme(
                'strata-basic' === $stylesheet
                    ? ['Version' => $parentVersion, 'Name' => 'Strata Basic', 'Description' => 'Parent']
                    : ['Version' => '1.0.0', 'Name' => 'My Child', 'Description' => 'Child']
            )
        );
        Functions\when('get_transient')->justReturn([
            'version'  => '1.2.0',
            'html_url' => 'https://github.com/o/r/releases/tag/v1.2.0',
            'zip_url'  => 'https://api.github.com/repos/o/r/releases/assets/1',
            'body'     => 'Notes',
        ]);
    }

    public function test_check_for_update_with_child_theme_uses_parent_version(): void {
        $this->stubChildThemeActive('1.2.0');

        $transient = (object) ['checked' => ['strata-basic' => '1.2.0', 'my-child' => '1.0.0']];
        $result = (new Updates('o/r'))->check_for_update($transient);

        $this->assertArrayNotHasKey('strata-basic', $result->response ?? []);
    }

    public function test_check_for_update_with_child_theme_offers_newer_parent_release(): void {
        $this->stubChildThemeActive('1.1.0');

        $transient = (object) ['checked' => ['strata-basic' => '1.1.0', 'my-child' => '3.0.0']];
        $result = (new Updates('o/r'))->check_for_update($transient);

        $this->assertSame('1.2.0', $result->response['strata-basic']['new_version']);
    }

    public function test_check_for_update_falls_back_to_parent_header_when_not_in_checked(): void {
        $this->stubChildThemeActive('1.2.0');

        $transient = (object) ['checked' => ['my-child' => '1.0.0']];
        $result = (new Updates('o/r'))->check_for_update($transient);

        $this->assertArrayNotHasKey('strata-basic', $result->response ?? []);
    }

    public function test_theme_info_with_child_theme_describes_parent(): void {
        $this->stubChildThemeActive('1.1.0');

        $info = (new Updates('o/r'))->theme_info(false, 'theme_information', (object) ['slug' => 'strata-basic']);

        $this->assertSame('Strata Basic', $info->name);
        $this->assertSame('Parent', $info->sections['description']);
        $this->assertSame('1.2.0', $info->version);
    }
}
