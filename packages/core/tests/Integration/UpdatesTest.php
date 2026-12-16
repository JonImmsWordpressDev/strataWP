<?php

declare(strict_types=1);

namespace StrataWP\Tests\Integration;

use StrataWP\Components\Updates;
use WP_Error;

/**
 * GitHub is replaced with a `pre_http_request` stub, so the component runs
 * through the real WordPress HTTP API, transients and upgrader filter.
 */
final class UpdatesTest extends IntegrationTestCase {
    private const API = 'https://api.github.com/repos/acme/strata-fixture';

    private const ZIP = self::API . '/releases/assets/101';

    private const SUM = self::API . '/releases/assets/102';

    private const ZIP_BODY = 'PK fake theme zip';

    /** @var array<string, array{0: int, 1: string, 2?: array<string, string>}> URL => [status, body, headers] */
    private array $responses = array();

    /** @var array<int, array{url: string, headers: array<string, string>}> */
    private array $requests = array();

    public function set_up(): void {
        parent::set_up();

        delete_transient('stratawp_github_release');
        $this->responses = array();
        $this->requests  = array();

        add_filter('pre_http_request', array($this, 'fake_github'), 10, 3);
    }

    /**
     * @param false|array<string, mixed>|WP_Error $pre
     * @param array<string, mixed>                $args
     * @return array<string, mixed>
     */
    public function fake_github($pre, array $args, string $url): array {
        $this->requests[] = array('url' => $url, 'headers' => (array) ($args['headers'] ?? array()));

        $response = $this->responses[$url] ?? array(404, 'Not Found');

        if (200 === $response[0] && !empty($args['stream']) && is_string($args['filename'] ?? null)) {
            file_put_contents($args['filename'], $response[1]);
        }

        return array(
            'headers'  => $response[2] ?? array(),
            'body'     => $response[1],
            'response' => array('code' => $response[0], 'message' => ''),
            'cookies'  => array(),
            'filename' => $args['filename'] ?? null,
        );
    }

    public function test_offers_a_newer_release_in_the_theme_update_transient(): void {
        $this->publishRelease('v1.2.0', hash('sha256', self::ZIP_BODY));

        $updates = new Updates('acme/strata-fixture', 'strata-fixture.zip');
        $updates->initialize();

        $transient = apply_filters(
            'pre_set_site_transient_update_themes',
            (object) array('checked' => array(FixtureTheme::SLUG => FixtureTheme::VERSION), 'response' => array())
        );

        $this->assertSame(
            array(
                'theme'       => FixtureTheme::SLUG,
                'new_version' => '1.2.0',
                'url'         => 'https://github.com/acme/strata-fixture/releases/tag/v1.2.0',
                'package'     => self::ZIP,
            ),
            $transient->response[FixtureTheme::SLUG]
        );

        // The release is cached, so a second check makes no request.
        $count = count($this->requests);
        $updates->check_for_update((object) array('checked' => array(FixtureTheme::SLUG => FixtureTheme::VERSION)));
        $this->assertCount($count, $this->requests);
    }

    public function test_no_update_when_the_release_is_not_newer(): void {
        $this->publishRelease('v' . FixtureTheme::VERSION, hash('sha256', self::ZIP_BODY));

        $transient = (new Updates('acme/strata-fixture'))->check_for_update(
            (object) array('checked' => array(FixtureTheme::SLUG => FixtureTheme::VERSION), 'response' => array())
        );

        $this->assertSame(array(), $transient->response);
    }

    public function test_verified_download_returns_the_zip_when_the_checksum_matches(): void {
        $this->publishRelease('v1.2.0', hash('sha256', self::ZIP_BODY) . '  strata-fixture.zip');

        $updates = new Updates('acme/strata-fixture', 'strata-fixture.zip');
        $updates->initialize();

        $file = apply_filters('upgrader_pre_download', false, self::ZIP, null);

        $this->assertIsString($file);
        $this->assertSame(self::ZIP_BODY, file_get_contents($file));
        wp_delete_file($file);

        // The asset redirect is followed by hand to the storage host.
        $this->assertContains('https://objects.example.com/zip', array_column($this->requests, 'url'));
    }

    public function test_verified_download_refuses_a_mismatched_zip(): void {
        $this->publishRelease('v1.2.0', str_repeat('0', 64));

        $result = (new Updates('acme/strata-fixture', 'strata-fixture.zip'))->verified_download(false, self::ZIP);

        $this->assertWPError($result);
        $this->assertSame('stratawp_checksum_mismatch', $result->get_error_code());
    }

    public function test_verified_download_refuses_a_release_without_a_checksum_asset(): void {
        $this->publishRelease('v1.2.0', null);

        $result = (new Updates('acme/strata-fixture', 'strata-fixture.zip'))->verified_download(false, self::ZIP);

        $this->assertWPError($result);
        $this->assertSame('stratawp_checksum_missing', $result->get_error_code());
    }

    public function test_verified_download_leaves_other_packages_to_wordpress(): void {
        $updates = new Updates('acme/strata-fixture', 'strata-fixture.zip');

        $this->assertFalse($updates->verified_download(false, 'https://downloads.wordpress.org/theme/other.zip'));
        $this->assertSame(array(), $this->requests);
    }

    private function publishRelease(string $tag, ?string $checksum): void {
        $assets = array(
            array('name' => 'strata-fixture.zip', 'url' => self::ZIP),
        );
        if (null !== $checksum) {
            $assets[] = array('name' => 'strata-fixture.zip.sha256', 'url' => self::SUM);
            $this->responses[self::SUM] = array(200, $checksum . "\n");
        }

        $this->responses[self::API . '/releases/latest'] = array(
            200,
            (string) wp_json_encode(
                array(
                    'tag_name' => $tag,
                    'html_url' => 'https://github.com/acme/strata-fixture/releases/tag/' . $tag,
                    'body'     => 'Release notes',
                    'assets'   => $assets,
                )
            ),
        );
        $this->responses[self::ZIP] = array(302, '', array('location' => 'https://objects.example.com/zip'));
        $this->responses['https://objects.example.com/zip'] = array(200, self::ZIP_BODY);
    }
}
