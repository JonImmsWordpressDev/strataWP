<?php
/**
 * Minimal stand-in for WordPress's WP_Theme_JSON_Data, the object passed to
 * the `wp_theme_json_data_*` filters. It holds the theme.json data and
 * records every update_with() call so tests can read what a filter merged.
 *
 * Like WP_Theme_JSON::__construct, it keys the presets by origin, so
 * get_data() returns `settings.typography.fontFamilies` as
 * `['theme' => [...]]`, the shape a filter sees in WordPress.
 */

declare(strict_types=1);

class WP_Theme_JSON_Data {

    /** Preset paths under a settings node, as in WP_Theme_JSON::PRESETS_METADATA. */
    private const PRESET_PATHS = array(
        array('color', 'palette'),
        array('color', 'gradients'),
        array('color', 'duotone'),
        array('typography', 'fontSizes'),
        array('typography', 'fontFamilies'),
        array('spacing', 'spacingSizes'),
        array('shadow', 'presets'),
        array('dimensions', 'aspectRatios'),
    );

    /** @var array<string, mixed> */
    private array $data;

    /** @var list<array<string, mixed>> The arrays passed to update_with(), in order. */
    public array $updates = array();

    /**
     * @param array<string, mixed> $data   Theme.json data, as in a theme.json file.
     * @param string               $origin The origin of the data: default, theme, user.
     */
    public function __construct(array $data = array('version' => 3), string $origin = 'theme') {
        if (isset($data['settings']) && is_array($data['settings'])) {
            $data['settings'] = self::key_presets_by_origin($data['settings'], $origin);
            foreach ((array) ($data['settings']['blocks'] ?? array()) as $block => $settings) {
                if (is_array($settings)) {
                    $data['settings']['blocks'][$block] = self::key_presets_by_origin($settings, $origin);
                }
            }
        }
        $this->data = $data;
    }

    /**
     * @param array<string, mixed> $settings
     * @return array<string, mixed>
     */
    private static function key_presets_by_origin(array $settings, string $origin): array {
        foreach (self::PRESET_PATHS as [$group, $name]) {
            $preset = $settings[$group][$name] ?? null;
            if (is_array($preset) && (isset($preset[0]) || empty($preset))) {
                $settings[$group][$name] = array($origin => $preset);
            }
        }
        return $settings;
    }

    /**
     * @return array<string, mixed>
     */
    public function get_data(): array {
        return $this->data;
    }

    /**
     * @param array<string, mixed> $new_data
     */
    public function update_with(array $new_data): self {
        $this->updates[] = $new_data;
        return $this;
    }
}
