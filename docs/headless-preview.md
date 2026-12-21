# Headless preview security

> **Beta.** The headless frontend (`@stratawp/headless` and the Next.js app `create-stratawp` scaffolds) is new and may change in a minor release. Please [report problems](https://github.com/JonImmsWordpressDev/StrataWP/issues).

How draft previews work between WordPress (the core `Headless` component) and a Next.js frontend built with `@stratawp/headless`, and what each side guarantees.

## The flow

1. The editor clicks Preview. WordPress builds a token over the post's `id`, post `type`, public `path` and an expiry `exp` (now plus `stratawp_headless_preview_ttl`, 300 seconds by default), signed with HMAC-SHA256 and the shared `STRATAWP_HEADLESS_SECRET`. Only users who can preview the post get a preview link.
2. The browser opens the frontend's `/api/draft?token=...`. `createDraftModeRoute()` verifies the signature and expiry, refuses an off-site redirect path, turns on Next.js draft mode and stores the token in an HttpOnly `stratawp_preview` cookie that expires with the token. It then redirects to the post's path with `preview_id` and `preview_type`.
3. The page calls `getPreviewState()`, which verifies the cookie's token again, and loads a draft only when `isPreviewTarget()` says the requested `preview_id` and `preview_type` equal the token's `id` and `type`. Only then does it use the server-side application password client.
4. Any other `preview_id` renders the published version, or a 404 for an entry that is not published. A token for a page never loads a post with the same id.
5. When the token expires (or the cookie is missing or forged) while draft mode is still on, the page redirects to `/api/draft/exit`, which turns draft mode off and deletes the cookie. Clicking Preview again issues a fresh token.

## Why it matters

Draft mode is a browser-wide cookie and the preview client authenticates with an editor-level application password, so it can read every draft and private post. Without the token check, a Contributor who previewed their own draft could read other users' drafts by changing `preview_id`. The application password must stay on the server (never import `previewClient()` from a `'use client'` component).

## Frontends created before 3.1.0

The scaffolded page is a copy in your own project, so updating the package does not fix it. A frontend created by `create-stratawp` 3.0.3 or earlier still loads any `preview_id` while draft mode is on, until you change the page:

1. In the frontend folder, run `pnpm add @stratawp/headless@^0.11.0`.
2. In `app/[...slug]/page.tsx`, replace the `draftMode()` check in `loadEntry()` with `getPreviewState()` and `isPreviewTarget()`, as in the [current scaffold](../packages/cli/templates/frontends/nextjs/app/%5B...slug%5D/page.tsx).
3. Check that `app/api/draft/exit/route.ts` exports `createExitDraftModeRoute()`. The page redirects there when the token expires.
4. Test it: preview a draft, then change `preview_id` in the address bar to another draft's id. You should see the published version or a 404, never the other draft.

## What stays your responsibility

- Keep `STRATAWP_HEADLESS_SECRET` long, random and identical on both sides, and never expose it to the browser.
- Give the preview application password to a user with the least role that can read drafts you want to preview.
- If you add your own routes that read drafts, gate them with `getPreviewState()` and `isPreviewTarget()` the same way.
