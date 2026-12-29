import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'

export interface ToolDefinition {
  name: string
  description: string
  /** JSON Schema of the arguments. */
  input: Record<string, unknown>
  /** True when the tool never changes anything. State checks refuse tools that say false. */
  readOnly: boolean
  run: (args: any) => Promise<Record<string, unknown> | string>
}

/** A refused connection arrives as an AggregateError without a message: one error per address tried. */
function messageOf(error: unknown): string {
  if (error instanceof AggregateError) {
    return error.errors.map(messageOf).join('; ')
  }
  return (error as Error).message || String(error)
}

const VERSION = '0.1.0'

/** An MCP server from a list of tools. Objects are returned as structured content and as JSON text. */
export function defineServer(
  name: string,
  tools: ToolDefinition[],
  options: { instructions?: string; close?: () => Promise<unknown> } = {},
): Server {
  const server = new Server(
    { name, version: VERSION },
    { capabilities: { tools: {} }, instructions: options.instructions },
  )
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: { type: 'object' as const, ...tool.input },
      annotations: { readOnlyHint: tool.readOnly },
    })),
  }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const tool = tools.find((candidate) => candidate.name === params.name)
    try {
      if (!tool) {
        throw new Error(`There is no tool named ${params.name}`)
      }
      const result = await tool.run(params.arguments ?? {})
      if (typeof result === 'string') {
        return { content: [{ type: 'text', text: result }] }
      }
      // Dates and similar become JSON here, so in-process and remote connectors return the same values.
      const text = JSON.stringify(result, null, 2)
      return { content: [{ type: 'text', text }], structuredContent: JSON.parse(text) }
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: messageOf(error) }] }
    }
  })
  if (options.close) {
    server.onclose = () => void options.close!().catch(() => {})
  }
  return server
}
