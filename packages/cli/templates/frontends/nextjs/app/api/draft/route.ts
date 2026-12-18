import { createDraftModeRoute } from '@stratawp/headless/next'

// WordPress's Preview button lands here with a signed, short-lived token.
// The draft's id rides along so drafts without a slug can still be loaded;
// pages load it only when it matches the token (kept in a cookie until it expires).
export const GET = createDraftModeRoute({
  secret: process.env.STRATAWP_HEADLESS_SECRET ?? '',
  resolvePath: (claims) =>
    `${claims.path}${claims.path.includes('?') ? '&' : '?'}preview_id=${claims.id}&preview_type=${encodeURIComponent(claims.type)}`,
})
