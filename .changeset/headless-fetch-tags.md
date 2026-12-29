---
'@stratawp/headless': patch
---

The WordPress client now passes `revalidate` and `tags` on to Next.js as `fetch`'s `next` option, so `createRevalidateRoute()`'s tag revalidation clears tagged fetches. `getAllPosts()` and `getAllPages()` use their options argument and tag their fetches `wp:post` and `wp:page` by default.
