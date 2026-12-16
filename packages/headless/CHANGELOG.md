# @stratawp/headless

## 0.10.0

### Minor Changes

- b30bd2d: `@stratawp/headless` supports React 19 (`peerDependencies.react` is `^18.0.0 || ^19.0.0`). React is now only a peer dependency: the package no longer installs its own React 18, which gave a React 19 app two copies of React.

## 0.9.0

### Minor Changes

- 9dc5716: Publish the headless additions that were merged without a release: the `blocks` REST field types and helpers (`getBlocks`, `flattenBlocks`, `createBlockGuard`), App Router draft mode (`createDraftModeRoute`, `createExitDraftModeRoute`, `isDraftMode`), signed preview tokens and revalidation webhooks (`createRevalidateRoute`, `verifyPreviewToken`, `verifyWebhookSignature`), and an ESM-safe `next/cache` import. The `create-stratawp` headless frontend depends on them.

### Patch Changes

- 689e7e2: SEO titles and descriptions from `generatePostSEO`, `generatePageSEO` and `extractExcerpt` now decode the entities WordPress adds to rendered titles and excerpts (`&#8217;`, `&#8220;`, `&#8211;`, `&hellip;`, `[&hellip;]` and other numeric entities), so search snippets and social cards read `Jon’s “Guide”` instead of `Jon&#8217;s &#8220;Guide&#8221;`. An escaped entity such as `&amp;lt;` is now decoded once, to `&lt;`, instead of twice.
