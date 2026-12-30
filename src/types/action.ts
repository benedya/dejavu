import type { Target } from './target.js'
import type { ToolCall } from './tool-call.js'

/** Exactly one key is set. The schema enforces it. */
export interface Action {
  goto?: string
  click?: Target
  fill?: Target & { value: string | number }
  select?: Target & { value: string | number }
  press?: Target & { key: string }
  mcp?: ToolCall
}
