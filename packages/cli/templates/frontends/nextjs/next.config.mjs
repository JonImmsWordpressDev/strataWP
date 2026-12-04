const wordpressUrl = process.env.WORDPRESS_URL ? new URL(process.env.WORDPRESS_URL) : null

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Media Library images are served by WordPress.
    remotePatterns: wordpressUrl
      ? [{ protocol: wordpressUrl.protocol.replace(':', ''), hostname: wordpressUrl.hostname }]
      : [],
  },
}

export default nextConfig
