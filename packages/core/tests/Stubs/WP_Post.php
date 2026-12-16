<?php
/**
 * Minimal stand-in for WordPress's WP_Post: a property bag with the fields
 * the components read. Nav menu items carry extra properties such as
 * `classes`, so dynamic properties stay allowed, as in core.
 */

declare(strict_types=1);

#[\AllowDynamicProperties]
final class WP_Post {

    public int $ID = 0;
    public string $post_type = 'post';
    public string $post_status = 'publish';
    public string $post_name = '';
    public string $post_title = '';

    /**
     * @param array<string, mixed> $props Properties to set on the post.
     */
    public function __construct(array $props = array()) {
        foreach ($props as $key => $value) {
            $this->$key = $value;
        }
    }
}
