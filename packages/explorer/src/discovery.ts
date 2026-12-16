/**
 * Component discovery on its own, without the dev server, so tools such as
 * the MCP server can import it without Express or Vite.
 */

export * from './types.js'
export * from './utils/component-discovery.js'
