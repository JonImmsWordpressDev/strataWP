import Link from 'next/link'
import { publicClient, relativePath } from '@/lib/wordpress'

// Rebuilt at most every 5 minutes, and right away when WordPress sends the publish webhook.
export const revalidate = 300

export default async function HomePage() {
  const { data: posts } = await publicClient().getPosts({ per_page: 10 })

  return (
    <>
      <h1>Latest posts</h1>
      {posts.length === 0 ? (
        <p>No posts yet. Publish one in WordPress and it shows up here.</p>
      ) : (
        <ul className="post-list">
          {posts.map((post) => (
            <li key={post.id}>
              <h2>
                <Link
                  href={relativePath(post.link)}
                  dangerouslySetInnerHTML={{ __html: post.title.rendered }}
                />
              </h2>
              <div dangerouslySetInnerHTML={{ __html: post.excerpt.rendered }} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
