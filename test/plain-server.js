// Like many community servers: JSON as text, no structured content, no annotations.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

const server = new McpServer({ name: 'plain', version: '1.0.0' })
server.registerTool('rows', { description: 'Rows' }, async () => ({
  content: [{ type: 'text', text: '[{"status":"pending"}]' }],
}))
await server.connect(new StdioServerTransport())
