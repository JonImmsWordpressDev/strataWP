import { isSafeRedirectPath } from '@stratawp/headless'
import { createRevalidateRoute } from '@stratawp/headless/next'

// WordPress posts a signed webhook here on publish, update, unpublish and trash.
// The handler revalidates the changed path; the home page lists posts, so it is refreshed too.
export const POST = createRevalidateRoute({
  secret: process.env.STRATAWP_HEADLESS_SECRET ?? '',
  onRevalidate: async (payload) => {
    const { revalidatePath } = await import('next/cache')
    if (typeof payload.path === 'string' && isSafeRedirectPath(payload.path)) {
      // WordPress paths end in a slash; Next.js routes do not.
      revalidatePath(payload.path.replace(/\/+$/, '') || '/')
    }
    revalidatePath('/')
    revalidatePath('/sitemap.xml')
  },
})
