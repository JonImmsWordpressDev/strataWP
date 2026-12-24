---
'@stratawp/cli': patch
---

New themes start in better shape:

- The header shows the site's own menu. It had fixed links to Home and `/sample-page/`.
- The skip link moves keyboard focus. The theme's smooth-scroll script stopped the browser from doing it, so the script is gone and CSS does the scrolling, only for visitors who have not asked for reduced motion.
- The front page shows the content of the page chosen under Settings > Reading. It always showed the sample content.
- `pnpm lint:js` (ESLint), `pnpm lint:php` (WordPress coding standards) and `pnpm format` (Prettier) are set up. `bundle` leaves Composer's development packages out of its "not bundled" note.
- The README describes the new theme, not the StrataWP repository.
- The theme no longer logs "StrataWP theme loaded!" to the browser console.
- The basic theme preloads its font in the block editor too.
