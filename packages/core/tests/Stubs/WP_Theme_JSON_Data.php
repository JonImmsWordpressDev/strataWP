<?php
/**
 * Minimal stand-in for WordPress's WP_Theme_JSON_Data, the object passed to
 * the `wp_theme_json_data_*` filters. It holds the theme.json data and
 * records every update_with() call so tests can read what a filter merged.
 */

declare(strict_types=1);

class WP_Theme_JSON_Data {

    /** @var array<string, mixed> */
    private array $data;

    /** @var list<array<string, mixed>> The arrays passed to update_with(), in order. */
    public array $updates = array();

    /**
     * @param array<string, mixed> $data Theme.json data, as get_data() returns it.
     */
    public function __construct(array $data = array()) {
        $this->data = $data;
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
