import type { Target } from '#types/target'
import type { ToolCall } from '#types/tool-call'

export interface Capture {
  from: 'url' | 'text' | 'value' | 'attribute' | 'mcp'
  target?: Target
  call?: ToolCall
  attribute?: string
  regex?: string
}
