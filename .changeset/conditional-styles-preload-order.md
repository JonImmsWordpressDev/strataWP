---
'@stratawp/cli': patch
'create-stratawp': patch
---

The core PHP framework bundled in the templates now prints ConditionalStyles' preload links after the enqueued stylesheets (`wp_head` priority 10 instead of 2). A preloaded sheet applies where its `<link>` sits, so at 2 the conditional sheets came before the global sheets in the cascade and lost style ties to them. The new `stratawp_conditional_styles_preload_priority` filter changes the priority.
