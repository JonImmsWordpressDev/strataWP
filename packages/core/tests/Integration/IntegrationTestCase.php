<?php
/**
 * Base class: activates the fixture theme and resets the asset registries.
 */

declare(strict_types=1);

namespace StrataWP\Tests\Integration;

use WP_UnitTestCase;

abstract class IntegrationTestCase extends WP_UnitTestCase {
    public function set_up(): void {
        parent::set_up();

        switch_theme(FixtureTheme::SLUG);
        $this->assertSame(FixtureTheme::SLUG, get_template(), 'The fixture theme should be active.');

        $this->resetAssetRegistries();
    }

    public function tear_down(): void {
        $this->resetAssetRegistries();
        parent::tear_down();
    }

    private function resetAssetRegistries(): void {
        $GLOBALS['wp_scripts']        = null;
        $GLOBALS['wp_styles']         = null;
        $GLOBALS['wp_script_modules'] = null;
    }
}
