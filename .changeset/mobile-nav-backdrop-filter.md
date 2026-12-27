---
'@stratawp/cli': patch
---

The phone menu in the advanced and store templates now covers the whole screen. The sticky header had `backdrop-filter: blur(10px)`, which makes the header the containing block for the navigation block's fixed overlay, so the open menu was squeezed into the header's height and hid every link after the first. The blur now sits on a `::before` pseudo-element of the header, which keeps the effect and leaves the overlay free. The menu smoke test in all three templates now checks that the open menu fills the viewport.
