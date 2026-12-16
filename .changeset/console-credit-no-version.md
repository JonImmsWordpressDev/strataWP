---
'@stratawp/cli': patch
---

The browser console credit no longer prints the StrataWP version, so anonymous visitors cannot match a site to a framework release. It still prints "This site proudly runs on the StrataWP theme framework" through `wp_print_inline_script_tag` (CSP nonce filters apply), and `stratawp_console_credit` still turns it off.
