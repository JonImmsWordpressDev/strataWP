# Design Tokens (W3C DTCG) to theme.json

A theme can keep its palette, gradients, shadows, font sizes, font families and spacing sizes in design token files instead of writing them by hand in `theme.json`. The files use the [W3C Design Tokens (DTCG)](https://www.designtokens.org/) format (`$value`, `$type`), so a design tool such as Tokens Studio can open and edit them. `stratawp tokens` and the Vite plugin's `tokens.source` step generate the matching `theme.json` presets, plus CSS custom properties, and check colour contrast.

The basic example theme (`examples/basic-theme/tokens/`) is a working example: generating from it reproduces its `theme.json` byte for byte.

## Files

Put the token files in `tokens/` at the theme root. Any `*.json` file in the folder or its subfolders is read; Tokens Studio's `$themes.json` and `$metadata.json` are skipped. By convention each file holds one theme.json section:

| File                     | Top-level group | `$type`      | theme.json setting                 |
| ------------------------ | --------------- | ------------ | ---------------------------------- |
| `tokens/color.json`      | `color`         | `color`      | `settings.color.palette`           |
| `tokens/typography.json` | `fontSize`      | `dimension`  | `settings.typography.fontSizes`    |
| `tokens/typography.json` | `fontFamily`    | `fontFamily` | `settings.typography.fontFamilies` |
| `tokens/spacing.json`    | `spacing`       | `dimension`  | `settings.spacing.spacingSizes`    |
| `tokens/gradient.json`   | `gradient`      | `gradient`   | `settings.color.gradients`         |
| `tokens/shadow.json`     | `shadow`        | `shadow`     | `settings.shadow.presets`          |

The group name decides the section, not the file name. Other top-level groups are not presets, but tokens can alias them, so a primitives set works: `"$value": "{base.blue-600}"`.

- A token's key is the preset **slug**. Tokens in a nested group get a slug of their path joined with `-` (`color.brand.light` becomes `brand-light`).
- `$description` is the preset **name** (the label in the editor). Without it the slug is used.
- `$type` can be set on the group and is inherited. A token whose `$type` does not match its group is an error.
- `$value` may be an alias (`"{color.base}"`), resolved across all files.

Values:

- **Colours**: a CSS colour string (`"#0000ff"`), or a DTCG colour object (`{"colorSpace": "srgb", "components": [0, 0, 1], "hex": "#0000ff"}`, written to theme.json as hex).
- **Dimensions**: a CSS string (`"20px"`) or a DTCG dimension object (`{"value": 20, "unit": "px"}`).
- **Font families**: a CSS font stack string, or a list of family names (`["Outfit", "sans-serif"]`). Names that are not plain identifiers are quoted (`'Segoe UI'`).
- **Gradients**: a DTCG gradient, a list of at least two stops, each `{"color": ..., "position": 0 to 1}`. It is written as `linear-gradient(<angle>, <color> <position>%, ...)` at the angle in `$extensions["org.wordpress"].angle` (default `180deg`). A stop whose colour aliases a `color` token (`"{color.primary}"`) is written as `var(--wp--preset--color--primary)`, so a palette change reaches the gradient; any other colour (a literal, or an alias to a primitive such as `{base.blue}`) is written as the colour itself. Only `linear-gradient` is generated.
- **Shadows**: a DTCG shadow, one layer `{"color", "offsetX", "offsetY", "blur", "spread", "inset"}` or a list of layers (written comma separated). `color`, `offsetX`, `offsetY` and `blur` are required; the dimensions are CSS strings (`"4px"`, `"0"`) or DTCG dimension objects. Each layer is written as `[inset] <offsetX> <offsetY> <blur> [<spread>] <color>`: `spread` is left out when the token has none (CSS reads it as 0), and `inset` is written only when `true`. A colour that aliases a `color` token is written as `var(--wp--preset--color--<slug>)`, as in gradients.

```json
{
  "shadow": {
    "$type": "shadow",
    "light": {
      "$value": { "color": "rgb(10, 10, 10, 0.1)", "offsetX": "0", "offsetY": "0", "blur": "50px" },
      "$description": "Light"
    }
  }
}
```

```json
{
  "gradient": {
    "$type": "gradient",
    "primary-contrast": {
      "$value": [
        { "color": "{color.primary}", "position": 0 },
        { "color": "{color.contrast}", "position": 1 }
      ],
      "$description": "Primary to Contrast",
      "$extensions": { "org.wordpress": { "angle": "0deg" } }
    }
  }
}
```

## WordPress-only data: `$extensions["org.wordpress"]`

DTCG has no place for a few things theme.json needs, so they sit in the `org.wordpress` extension, which design tools keep but ignore:

```json
{
  "fontSize": {
    "$type": "dimension",
    "medium": {
      "$value": "20px",
      "$description": "Medium",
      "$extensions": { "org.wordpress": { "fluid": { "min": "18px", "max": "20px" } } }
    },
    "small": {
      "$value": "18px",
      "$description": "Small",
      "$extensions": { "org.wordpress": { "fluid": false } }
    }
  }
}
```

| Extension key   | On                        | theme.json                                                                                                                |
| --------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `fluid`         | font size tokens          | the preset's `fluid` (`false` or `{ "min", "max" }`)                                                                      |
| `size`          | font size, spacing tokens | the preset's `size`, used instead of `$value`; for values that are not a DTCG dimension, such as `clamp(30px, 4vw, 40px)` |
| `fontFace`      | font family tokens        | the preset's `fontFace` list, as written (`file:./assets/fonts/...` sources)                                              |
| `angle`         | gradient tokens           | the `linear-gradient()` angle or direction (`90deg`, `to right`); `180deg` when absent                                    |
| `contrastPairs` | the `color` group         | not written; the pairs to check (below)                                                                                   |

With `size`, keep a plain dimension in `$value` (the clamp's maximum, for example) so design tools still have a value to show.

## Contrast checks

List the foreground/background pairs the theme uses on the `color` group:

```json
{
  "color": {
    "$type": "color",
    "$extensions": {
      "org.wordpress": {
        "contrastPairs": [
          ["contrast", "base"],
          ["primary", "base"],
          ["base", "primary", "large"],
          ["neutral", "base", "ui"]
        ]
      }
    }
  }
}
```

Each pair is `[foreground, background]` by colour slug, with an optional level: `text` (the default) needs WCAG AA 4.5:1, `large` (large text) and `ui` (components and graphics) need 3:1. A pair below its minimum is reported as `contrast "gray" on "base" is 4.47:1, below WCAG AA 4.5:1 for text`. Ratios are rounded down, so a near miss never prints as the minimum.

The pairs theme.json `styles` implies are checked as well, without being declared: `styles.color.text` on `styles.color.background`, and each element's text colour (`link`, `button`, `heading`, `h1` to `h6`, `caption`, ...) on its own background or, when it sets none, on the root background. Headings are checked as large text. Pseudo-states (`:hover`) and block styles are not read. Preset references (`var(--wp--preset--color--x)` or `var:preset|color|x`) resolve through the palette; a derived pair with the same slugs and level as a declared one is reported once.

Only hex and `rgb()` colours can be checked. A translucent foreground is composited over its background; a translucent background is composited over the page background (`styles.color.background`), and is reported as unchecked when there is none. A pair with anything else (`hsl()`, a `var()` outside the palette) or an unknown slug gets its own warning.

### The contrast gate

Contrast below AA is an error, not a warning, in CI (`CI` set, as on GitHub Actions) and in `stratawp bundle`: the Vite build fails (`tokens: { source: true }`), `stratawp tokens` exits 1, and `stratawp bundle` stops before building. Outside CI, the Vite build and `stratawp tokens` only warn. Unchecked pairs and unknown slugs stay warnings everywhere. Only themes with a `tokens/` folder are checked.

To turn the gate off, set `STRATAWP_CONTRAST=warn` (for example in the CI job's `env`); failures are then printed as warnings. `STRATAWP_CONTRAST=error` turns the gate on outside CI.

## WordPress default slugs

While `settings.color.defaultPalette`, `settings.typography.defaultFontSizes` or `settings.spacing.defaultSpacingSizes` is on (WordPress's default), WordPress drops a theme preset whose slug matches one of its own defaults (`black`, `white`, `vivid-red`, ...; `small`, `medium`, `large`, `x-large`, `xx-large`; `20` to `80`). Generation warns about each such slug. Rename the token, or set that `default*` setting to `false` in theme.json, as the basic theme does.

## What is written

Only the six preset lists above are generated, and only for the groups that exist in the token files: a theme with only `tokens/color.json` keeps its hand-written font sizes and spacing. Everything else in theme.json (styles, other settings, duotone, layout, the `default*` switches) is never touched and keeps its exact bytes. A list is rewritten only when it differs, in the file's own indentation, and each preset keeps the key order it already had, so regenerating an unchanged theme is a no-op.

A token file with an error (invalid JSON, a wrong `$type`, an unresolved or circular alias, a duplicate token or slug, a malformed extension) stops generation, and nothing is written.

## `stratawp tokens`

Run it in the theme directory:

```bash
stratawp tokens                 # write theme.json and dist/tokens.css
stratawp tokens --check         # write nothing; exit 1 if theme.json is out of date (for CI)
stratawp tokens --strict        # exit 1 on unchecked pairs and default-slug warnings too
stratawp tokens --no-css        # theme.json only
stratawp tokens --css assets/tokens.css --tokens design-tokens --theme-json theme.json
```

The CSS file holds the generated presets as WordPress's own custom properties (`--wp--preset--color--base`, `--wp--preset--font-size--large`, ...) for code outside WordPress, such as a headless frontend. WordPress itself generates these variables from theme.json.

## Vite plugin

```ts
strataWP({
  tokens: { source: true }, // read tokens/; or source: 'design-tokens'
})
```

The step runs when the build and the dev server start, and in dev again whenever a token file changes (the theme.json change then reloads the page through PHP HMR). A token error fails a build and is logged in dev; warnings are printed in both. With `tokens` enabled the build also writes `dist/tokens.json` and `dist/tokens.css` from the updated theme.json; `{ source: true, enabled: false }` only generates theme.json.

## Bake writes back to the tokens

In a theme with `tokens/`, `stratawp bake --only styles` writes Global Styles changes to the preset lists the tokens own (`color`, `gradient`, `shadow`, `fontSize`, `fontFamily`, `spacing`) back to the token files, then regenerates `theme.json` from them, so the next `stratawp tokens` keeps them. Only the presets the bake changes are written, and each file keeps its formatting and key order:

- A changed preset updates its token: `$value` (or `$extensions["org.wordpress"].size` when the token already uses it, or when the new size is not a plain dimension such as a `clamp()`), `$description` from the preset name, and `fluid` / `fontFace` in `org.wordpress`.
- A changed gradient updates its token's stops and `org.wordpress.angle` (added only when the angle is not `180deg`). A stop that is `var(--wp--preset--color--x)` becomes the alias of the colour token with that slug, and a stop that did not change keeps its token value, alias or not. Only `linear-gradient(<angle>, <color> <n>%, ...)` fits a gradient token: anything else (radial, conic, stops without positions) is reported as a token conflict.
- A changed shadow updates its token's layers. A layer that did not change keeps its token value (aliases and dimension objects included), a `var(--wp--preset--color--x)` colour becomes the alias of that colour token, and a single layer stays an object unless the token held a list. Only `[inset] <x> <y> <blur> [<spread>] <color>` layers fit a shadow token: anything else (no blur, `inset` last, the colour first, `none`) is reported as a token conflict.
- A new preset becomes a token in the file that holds its group (the first, in path order).
- A removed preset's token is deleted.
- An aliased token (`"$value": "{base.blue}"`) is not overwritten: the change is reported as a token conflict, `theme.json` keeps the token's value, and the next `bake:plan` lists the styles item again. A removed token that another token refers to is reported the same way.

Lists the tokens do not own still go to `theme.json`. The contrast and core-slug checks run on the regenerated presets and print as token warnings. When a token file has an error, nothing is written back and the bake says so. `bake:plan` shows the styles item as `presets → tokens/<file>.json`, with any token conflicts under it.
