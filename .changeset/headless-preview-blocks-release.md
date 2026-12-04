---
'@stratawp/headless': minor
---

Publish the headless additions that were merged without a release: the `blocks` REST field types and helpers (`getBlocks`, `flattenBlocks`, `createBlockGuard`), App Router draft mode (`createDraftModeRoute`, `createExitDraftModeRoute`, `isDraftMode`), signed preview tokens and revalidation webhooks (`createRevalidateRoute`, `verifyPreviewToken`, `verifyWebhookSignature`), and an ESM-safe `next/cache` import. The `create-stratawp` headless frontend depends on them.
