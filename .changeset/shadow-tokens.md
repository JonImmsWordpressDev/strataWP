---
'@stratawp/cli': minor
'@stratawp/vite-plugin': minor
---

Design tokens now generate theme.json shadows. A `shadow` group of DTCG shadow tokens (one layer, or a list of layers) becomes `settings.shadow.presets` as `[inset] <x> <y> <blur> [<spread>] <color>` values; a color that aliases a color token is written as `var(--wp--preset--color--<slug>)`. `stratawp bake` writes Global Styles shadow changes back to the shadow tokens, `dist/tokens.css` includes `--wp--preset--shadow--*`, and a shadow slug that matches a WordPress default (`natural`, `deep`, `sharp`, `outlined`, `crisp`) is warned about while `settings.shadow.defaultPresets` is on. The basic example's shadows now come from `tokens/shadow.json`.
