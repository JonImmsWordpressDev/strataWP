import type { Metadata } from 'next'
import Link from 'next/link'
import { draftMode } from 'next/headers'
import type { ReactNode } from 'react'
import './tokens.css'
import './globals.css'
import { siteUrl } from '@/lib/wordpress'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'StrataWP Headless', template: '%s | StrataWP Headless' },
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { isEnabled: preview } = await draftMode()
  return (
    <html lang="en">
      <body>
        {preview && (
          <p className="preview-bar">
            Previewing unpublished content. <a href="/api/draft/exit">Exit preview</a>
          </p>
        )}
        <header className="site-header">
          <Link href="/">StrataWP Headless</Link>
        </header>
        <main className="site-main">{children}</main>
      </body>
    </html>
  )
}
