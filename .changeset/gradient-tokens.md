---
'@stratawp/cli': minor
'@stratawp/vite-plugin': minor
---

Design tokens now generate theme.json gradients. A `gradient` group of DTCG gradient tokens becomes `settings.color.gradients` as `linear-gradient()` values, at the angle in `$extensions["org.wordpress"].angle` (default `180deg`); a stop that aliases a color token is written as `var(--wp--preset--color--<slug>)`, so palette changes reach the gradient. `stratawp bake` writes Global Styles gradient changes back to the gradient tokens, and `dist/tokens.css` includes `--wp--preset--gradient--*`. The basic example's gradient now comes from `tokens/gradient.json`.
