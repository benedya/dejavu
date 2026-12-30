import type { Json } from './json.js'

export interface ToolCall {
  connector: string
  tool: string
  args?: Record<string, Json>
}
