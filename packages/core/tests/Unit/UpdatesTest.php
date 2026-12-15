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

    public function callFindChecksumAsset(array $assets, string $zipUrl): string {
        return $this->find_checksum_asset($assets, $zipUrl);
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
        Filters\expectAdded('upgrader_pre_download')->with([\Mockery::type(Updates::class), 'verified_download'], 10, 3)->once();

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

    private const ZIP_URL      = 'https://api.github.com/repos/o/r/releases/assets/1';
    private const CHECKSUM_URL = 'https://api.github.com/repos/o/r/releases/assets/2';
    private const STORAGE_URL  = 'https://objects.githubusercontent.com/release-asset/1?sig=abc';
    private const ZIP_BYTES    = "PK\x03\x04 pretend theme zip";

    /** @var list<array{url: string, args: array}> */
    private array $requests = [];

    /** @var list<string> */
    private array $tempFiles = [];

    /**
     * A cached release for o/r and a fake GitHub: the zip asset redirects to a
     * storage host, which streams ZIP_BYTES; the checksum asset returns $checksum
     * (null = 404).
     */
    private function stubDownload(?string $checksum, string $checksumUrl = self::CHECKSUM_URL): void {
        $this->requests = [];
        Functions\when('get_transient')->justReturn([
            'version'      => '1.2.0',
            'html_url'     => 'https://github.com/o/r/releases/tag/v1.2.0',
            'zip_url'      => self::ZIP_URL,
            'checksum_url' => $checksumUrl,
            'body'         => 'Notes',
        ]);
        Functions\when('wp_parse_url')->alias(static fn($url, $component = -1) => parse_url($url, $component));
        Functions\when('is_wp_error')->alias(static fn($thing) => $thing instanceof \WP_Error);
        Functions\when('wp_remote_retrieve_response_code')->alias(static fn($r) => $r['response']['code']);
        Functions\when('wp_remote_retrieve_body')->alias(static fn($r) => $r['body']);
        Functions\when('wp_remote_retrieve_header')->alias(static fn($r, $name) => $r['headers'][$name] ?? '');
        Functions\when('wp_delete_file')->alias(static function ($file) {
            if (is_file($file)) {
                unlink($file);
            }
        });
        Functions\when('wp_tempnam')->alias(function () {
            $file = tempnam(sys_get_temp_dir(), 'swp');
            $this->tempFiles[] = $file;
            return $file;
        });
        Functions\when('wp_safe_remote_get')->alias(function ($url, $args) use ($checksum) {
            $this->requests[] = ['url' => $url, 'args' => $args];
            $reply = static fn(int $code, string $body = '', array $headers = []) =>
                ['response' => ['code' => $code], 'body' => $body, 'headers' => $headers];

            if (self::ZIP_URL === $url) {
                return $reply(302, '', ['location' => self::STORAGE_URL]);
            }
            if (self::STORAGE_URL === $url) {
                file_put_contents($args['filename'], self::ZIP_BYTES);
                return $reply(200);
            }
            if (self::CHECKSUM_URL === $url && null !== $checksum) {
                return $reply(200, $checksum);
            }
            return $reply(404);
        });
    }

    protected function cleanTempFiles(): void {
        foreach ($this->tempFiles as $file) {
            if (is_file($file)) {
                unlink($file);
            }
        }
        $this->tempFiles = [];
    }

    public function test_verified_download_returns_the_zip_when_the_checksum_matches(): void {
        $this->stubDownload(hash('sha256', self::ZIP_BYTES) . "  strata-basic.zip\n");

        $file = (new Updates('o/r'))->verified_download(false, self::ZIP_URL, null);

        $this->assertIsString($file);
        $this->assertSame(self::ZIP_BYTES, file_get_contents($file));
        // The redirect to the storage host is followed by the component.
        $this->assertSame(self::STORAGE_URL, end($this->requests)['url']);
        $this->assertSame(0, end($this->requests)['args']['redirection']);
        $this->cleanTempFiles();
    }

    public function test_verified_download_refuses_a_zip_that_does_not_match(): void {
        $this->stubDownload(str_repeat('a', 64) . "  strata-basic.zip\n");

        $result = (new Updates('o/r'))->verified_download(false, self::ZIP_URL, null);

        $this->assertInstanceOf(\WP_Error::class, $result);
        $this->assertSame('stratawp_checksum_mismatch', $result->get_error_code());
        $this->assertFileDoesNotExist($this->tempFiles[0]);
    }

    public function test_verified_download_refuses_a_release_without_a_checksum_asset(): void {
        $this->stubDownload(null, '');

        $result = (new Updates('o/r'))->verified_download(false, self::ZIP_URL, null);

        $this->assertInstanceOf(\WP_Error::class, $result);
        $this->assertSame('stratawp_checksum_missing', $result->get_error_code());
        $this->assertSame([], $this->requests, 'nothing is downloaded');
    }

    public function test_verified_download_refuses_when_the_checksum_asset_cannot_be_read(): void {
        $this->stubDownload(null);

        $result = (new Updates('o/r'))->verified_download(false, self::ZIP_URL, null);

        $this->assertInstanceOf(\WP_Error::class, $result);
        $this->assertSame('stratawp_checksum_missing', $result->get_error_code());
        $this->assertSame([], $this->tempFiles, 'the zip is not downloaded');
    }

    public function test_verified_download_refetches_a_release_cached_without_checksum_url(): void {
        $this->stubDownload(null);
        Functions\when('get_transient')->justReturn([
            'version'  => '1.2.0',
            'html_url' => 'https://github.com/o/r/releases/tag/v1.2.0',
            'zip_url'  => self::ZIP_URL,
            'body'     => 'Notes',
        ]);
        Functions\expect('delete_transient')->once()->with('stratawp_github_release');

        $result = (new Updates('o/r'))->verified_download(false, self::ZIP_URL, null);

        $this->assertSame('stratawp_checksum_missing', $result->get_error_code());
    }

    public function test_verified_download_leaves_other_packages_alone(): void {
        $this->stubDownload(null);
        $updates = new Updates('o/r');

        $this->assertFalse($updates->verified_download(false, 'https://downloads.wordpress.org/theme/x.zip', null));
        $this->assertFalse($updates->verified_download(false, 'https://api.github.com/repos/o/r-other/releases/assets/1', null));
        $this->assertSame('/tmp/other', $updates->verified_download('/tmp/other', self::ZIP_URL, null));
        $this->assertSame([], $this->requests);
    }

    public function test_parse_checksum_reads_sha256sum_output_or_a_bare_digest(): void {
        $hex = hash('sha256', 'x');
        $this->assertSame($hex, Updates::parse_checksum("$hex  strata-basic.zip\n"));
        $this->assertSame($hex, Updates::parse_checksum(strtoupper($hex)));
        $this->assertSame($hex, Updates::parse_checksum("$hex\n"));
        $this->assertNull(Updates::parse_checksum(''));
        $this->assertNull(Updates::parse_checksum('not a checksum'));
        $this->assertNull(Updates::parse_checksum($hex . 'ff  file'));
    }

    public function test_find_checksum_asset_pairs_the_sha256_with_the_chosen_zip(): void {
        $updates = new ExposedUpdates('o/r', 'theme.zip');
        $assets  = [
            ['name' => 'other.zip', 'url' => 'https://api/other'],
            ['name' => 'other.zip.sha256', 'url' => 'https://api/other-sum'],
            ['name' => 'theme.zip', 'url' => 'https://api/theme'],
            ['name' => 'theme.zip.sha256', 'url' => 'https://api/theme-sum'],
        ];

        $this->assertSame('https://api/theme-sum', $updates->callFindChecksumAsset($assets, 'https://api/theme'));
        $this->assertSame('', $updates->callFindChecksumAsset(array_slice($assets, 0, 3), 'https://api/theme'));
        $this->assertSame('', $updates->callFindChecksumAsset($assets, 'https://api.github.com/repos/o/r/zipball/v1'));
    }
}
