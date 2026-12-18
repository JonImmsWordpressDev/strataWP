---
'@stratawp/headless': minor
'@stratawp/cli': patch
---

Headless preview only loads the draft the preview token was issued for. `createDraftModeRoute()` now keeps the verified token in an HttpOnly `stratawp_preview` cookie that expires with it, the new `getPreviewState()` and `isPreviewTarget()` check a requested id and post type against it, and `createExitDraftModeRoute()` deletes the cookie. The Next.js frontend scaffold uses them, so a user who previews one draft can no longer read other drafts or private posts by changing `preview_id`, and the preview ends when its token expires.
