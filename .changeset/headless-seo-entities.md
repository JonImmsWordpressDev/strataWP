---
'@stratawp/headless': patch
---

SEO titles and descriptions from `generatePostSEO`, `generatePageSEO` and `extractExcerpt` now decode the entities WordPress adds to rendered titles and excerpts (`&#8217;`, `&#8220;`, `&#8211;`, `&hellip;`, `[&hellip;]` and other numeric entities), so search snippets and social cards read `Jon’s “Guide”` instead of `Jon&#8217;s &#8220;Guide&#8221;`. An escaped entity such as `&amp;lt;` is now decoded once, to `&lt;`, instead of twice.
