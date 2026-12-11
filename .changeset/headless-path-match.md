---
'@stratawp/cli': patch
'create-stratawp': patch
---

The headless Next.js frontend now matches a URL against the whole permalink, not only its last segment. Child pages that share a slug under different parents (`/about-us/team` and `/services/team`) each render their own page, and a path that only ends in a real slug (`/no-such-parent/team`, `/anything/hello-world`) is a 404 instead of a duplicate of that page with its own canonical URL.
