import type { Json } from '#types/json'

export interface ToolCall {
  connector: string
  tool: string
  args?: Record<string, Json>
}
