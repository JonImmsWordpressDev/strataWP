<?php

declare(strict_types=1);

namespace StrataWP\Tests\Unit;

use PHPUnit\Framework\TestCase;
use StrataWP\AssetVersion;

final class AssetVersionTest extends TestCase {
    private string $file;

    protected function setUp(): void {
        parent::setUp();
        AssetVersion::reset();
        $this->file = sys_get_temp_dir() . '/stratawp-ver-' . uniqid() . '.css';
    }

    protected function tearDown(): void {
        AssetVersion::reset();
        if (is_file($this->file)) {
            unlink($this->file);
        }
        parent::tearDown();
    }

    public function test_version_is_the_start_of_the_content_hash(): void {
        file_put_contents($this->file, "body{margin:0}\n");

        $this->assertSame(substr(hash('sha256', "body{margin:0}\n"), 0, 12), AssetVersion::of($this->file));
    }

    public function test_rewriting_the_same_content_keeps_the_version(): void {
        file_put_contents($this->file, "body{margin:0}\n");
        touch($this->file, time() - 3600);
        $first = AssetVersion::of($this->file);

        // A second build writes the same bytes with a new modification time.
        AssetVersion::reset();
        file_put_contents($this->file, "body{margin:0}\n");
        touch($this->file, time());

        $this->assertSame($first, AssetVersion::of($this->file));
    }

    public function test_changing_the_content_changes_the_version(): void {
        file_put_contents($this->file, "body{margin:0}\n");
        $first = AssetVersion::of($this->file);

        AssetVersion::reset();
        file_put_contents($this->file, "body{margin:1px}\n");

        $this->assertNotSame($first, AssetVersion::of($this->file));
    }

    public function test_missing_file_uses_the_fallback(): void {
        $this->assertSame('1.0.0', AssetVersion::of($this->file));
        $this->assertSame('x', AssetVersion::of($this->file, 'x'));
    }
}
