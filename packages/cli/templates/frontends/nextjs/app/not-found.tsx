import Link from 'next/link'

export default function NotFound() {
  return (
    <>
      <h1>Page not found</h1>
      <p>
        Nothing is published at this address. <Link href="/">Go to the home page</Link>.
      </p>
    </>
  )
}
