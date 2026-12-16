<?php
/**
 * PHPUnit bootstrap for StrataWP core integration tests.
 *
 * Runs core against a real WordPress through the WordPress PHPUnit suite
 * (WP_TESTS_DIR, which wp-env sets to /wordpress-phpunit). Core loads through
 * its Composer-free autoloader, the way a scaffolded theme loads it, and a
 * small fixture theme (see FixtureTheme) is written under wp-content before
 * WordPress scans for themes.
 */

declare(strict_types=1);

require_once __DIR__ . '/vendor/autoload.php';
require_once __DIR__ . '/FixtureTheme.php';

$stratawp_tests_dir = getenv('WP_TESTS_DIR');
if (false === $stratawp_tests_dir || '' === $stratawp_tests_dir) {
    $stratawp_tests_dir = rtrim(sys_get_temp_dir(), '/\\') . '/wordpress-tests-lib';
}

if (!is_file($stratawp_tests_dir . '/includes/functions.php')) {
    fwrite(STDERR, "WordPress PHPUnit suite not found in {$stratawp_tests_dir}. Set WP_TESTS_DIR, or run through wp-env (see README).\n");
    exit(1);
}

require_once $stratawp_tests_dir . '/includes/functions.php';

tests_add_filter(
    'muplugins_loaded',
    static function (): void {
        require_once dirname(__DIR__, 2) . '/autoload.php';

        \StrataWP\Tests\Integration\FixtureTheme::install(WP_CONTENT_DIR . '/stratawp-test-themes');
    }
);

require $stratawp_tests_dir . '/includes/bootstrap.php';

require_once __DIR__ . '/IntegrationTestCase.php';
