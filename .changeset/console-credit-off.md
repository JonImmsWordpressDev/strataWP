---
'@stratawp/cli': patch
---

Sites no longer print "This site proudly runs on the StrataWP theme framework" to the browser console. To keep the credit, add `add_filter( 'stratawp_console_credit', '__return_true' );` to the theme's `functions.php`.
