export type Connector =
  | { mcp: { command: string; args?: string[]; env?: Record<string, string>; cwd?: string }; page?: boolean }
  | { mcp: { url: string; headers?: Record<string, string> }; page?: boolean }
  | { builtin: 'http'; url: string }
  | { builtin: 'playwright' }

/** The connector that drives the browser: the built-in Playwright MCP, or another server marked `page: true`. */
export const isPageConnector = (connector: Connector): boolean =>
  ('mcp' in connector && connector.page === true) || ('builtin' in connector && connector.builtin === 'playwright')
