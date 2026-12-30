import type { Target } from './target.js'
import type { ToolCall } from './tool-call.js'

export interface Capture {
  from: 'url' | 'text' | 'value' | 'attribute' | 'mcp'
  target?: Target
  call?: ToolCall
  attribute?: string
  regex?: string
}
