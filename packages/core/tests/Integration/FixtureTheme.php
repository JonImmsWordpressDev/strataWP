<?php
/**
 * A minimal built StrataWP theme for the integration tests.
 *
 * Written at bootstrap rather than committed, because `dist/` is gitignored
 * across the monorepo and the images are binary.
 */

declare(strict_types=1);

namespace StrataWP\Tests\Integration;

final class FixtureTheme {
    public const SLUG = 'strata-fixture';

    public const VERSION = '1.0.0';

    /** 4x3 PNG, so wp_getimagesize() has real dimensions to read. */
    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAADElEQVQImWNgIAoAAAAnAAGfWjwcAAAAAElFTkSuQmCC';

    private static string $root = '';

    /**
     * Write the theme under $root, register $root as a theme directory and
     * remove it again when PHP exits.
     */
    public static function install(string $root): void {
        self::$root = $root;
        self::remove($root);

        $png = (string) base64_decode(self::PNG, true);

        foreach (self::files() + array(
            'dist/images/hero.png'  => $png,
            'dist/images/hero.avif' => 'avif sibling',
            'dist/images/hero.webp' => 'webp sibling',
            'dist/images/plain.png' => $png,
        ) as $path => $contents) {
            $file = $root . '/' . self::SLUG . '/' . $path;
            if (!is_dir(dirname($file))) {
                mkdir(dirname($file), 0777, true);
            }
            file_put_contents($file, $contents);
        }

        register_theme_directory($root);
        register_shutdown_function(static fn () => self::remove($root));
    }

    public static function dir(): string {
        return self::$root . '/' . self::SLUG;
    }

    /**
     * @return array<string, string>
     */
    private static function files(): array {
        $manifest = array(
            'src/js/main.ts'    => array(
                'file'         => 'assets/main-a1b2c3.js',
                'isEntry'      => true,
                'imports'      => array('_vendor-d4e5f6.js'),
                'css'          => array('assets/main-a1b2c3.css'),
                // Not written by Vite; AssetsTest checks core ignores it.
                'dependencies' => array('wp-i18n'),
            ),
            '_vendor-d4e5f6.js' => array(
                'file' => 'assets/vendor-d4e5f6.js',
                'css'  => array('assets/vendor-d4e5f6.css'),
            ),
            'src/js/editor.ts'  => array(
                'file' => 'assets/editor-g7h8i9.js',
                'css'  => array('assets/editor-g7h8i9.css'),
            ),
        );

        $block = array(
            'apiVersion' => 3,
            'name'       => self::SLUG . '/demo',
            'title'      => 'Demo',
            'category'   => 'widgets',
            'attributes' => array(
                'label' => array(
                    'type'    => 'string',
                    'default' => 'Hello from render.php',
                ),
            ),
            'render'     => 'file:./render.php',
        );

        return array(
            'style.css'                       => "/*\nTheme Name: Strata Fixture\nVersion: " . self::VERSION . "\nText Domain: " . self::SLUG . "\n*/\n",
            'index.php'                       => "<?php\n",
            'templates/index.html'            => "<!-- wp:post-content /-->\n",
            'inc/blocks-generated.php'        => "<?php\nreturn array( 'demo', 'missing', '../outside' );\n",
            'dist/.vite/manifest.json'        => (string) json_encode($manifest),
            'dist/assets/main-a1b2c3.js'      => "import './vendor-d4e5f6.js';\n",
            'dist/assets/main-a1b2c3.css'     => "body{margin:0}\n",
            'dist/assets/vendor-d4e5f6.js'    => "export {};\n",
            'dist/assets/vendor-d4e5f6.css'   => ".vendor{color:red}\n",
            'dist/assets/editor-g7h8i9.js'    => "\n",
            'dist/assets/editor-g7h8i9.css'   => ".editor-styles-wrapper{color:blue}\n",
            'dist/blocks/demo/block.json'     => (string) json_encode($block),
            'dist/blocks/demo/render.php'     => "<?php\n?><p <?php echo get_block_wrapper_attributes(); ?>><?php echo esc_html( \$attributes['label'] ); ?></p>\n",
        );
    }

    private static function remove(string $path): void {
        if (is_link($path) || is_file($path)) {
            unlink($path);
            return;
        }
        if (!is_dir($path)) {
            return;
        }
        foreach ((array) scandir($path) as $entry) {
            if ('.' !== $entry && '..' !== $entry) {
                self::remove($path . '/' . $entry);
            }
        }
        rmdir($path);
    }
}
