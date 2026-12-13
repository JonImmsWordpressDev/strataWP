---
'@stratawp/cli': minor
---

`stratawp bake:clear <environment>` and `stratawp deploy --clear-baked` remove the Site Editor database copies that `bake` queued. Templates and parts go to the trash (restore with `wp eval 'wp_untrash_post( <id> ); wp_publish_post( <id> );'`) and Global Styles is reset the way "Reset styles" does. Clearing asks first, never runs with `deploy --force` or `--dry-run`, and skips items edited again since the bake, items with an edited menu and items with no theme file. `bake` also refreshes items whose inlined menu changed and keeps open flags until they are gone from the files.
