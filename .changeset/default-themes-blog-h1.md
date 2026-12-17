---
'@stratawp/cli': patch
---

The basic, advanced and store themes no longer hide the blog, and every page has one skip link and one h1.

- **The landing page is `templates/front-page.html`** (it was `home.html`). WordPress uses `home.html` for the posts page, so a site with a separate Posts page showed the landing page there instead of its posts. The posts page now falls back to `index.html`, which lists posts. The front page looks the same.
- **One skip link.** The basic theme's header part added its own skip link next to the one WordPress adds to block themes; it is removed.
- **One h1 per page.** The site title renders as a paragraph (`level: 0` in `header-default`) with the same font, size, weight and line height, set on `core/site-title` in `theme.json`. The front page's hero heading is the h1, so a post or page keeps its own title as its only h1.

Existing themes made from these templates can apply the same changes: rename `templates/home.html` to `templates/front-page.html`, give the site title block `"level":0`, and make the hero heading level 1.
