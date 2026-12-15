<?php
/**
 * Minimal stand-in for WordPress's WP_Error: a code and a message, which is
 * all the components under test create or read.
 */

declare(strict_types=1);

class WP_Error {

    public function __construct(private string $code = '', private string $message = '') {}

    public function get_error_code(): string {
        return $this->code;
    }

    public function get_error_message(): string {
        return $this->message;
    }
}
