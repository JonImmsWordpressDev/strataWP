/**
 * `@wordpress/server-side-render` 4.x ships no type declarations, and
 * `@types/wordpress__server-side-render` is a stub that installs the latest
 * major instead. This declares the one component the dynamic blocks use.
 */
declare module '@wordpress/server-side-render' {
  import type { ComponentType } from 'react'

  interface ServerSideRenderProps {
    block: string
    attributes?: object
    className?: string
    httpMethod?: 'GET' | 'POST'
    urlQueryArgs?: Record<string, unknown>
    skipBlockSupportAttributes?: boolean
    EmptyResponsePlaceholder?: ComponentType<Record<string, unknown>>
    ErrorResponsePlaceholder?: ComponentType<Record<string, unknown>>
    LoadingResponsePlaceholder?: ComponentType<Record<string, unknown>>
  }

  const ServerSideRender: ComponentType<ServerSideRenderProps>
  export default ServerSideRender
}
