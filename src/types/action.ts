import type { Target } from '#types/target'
import type { ToolCall } from '#types/tool-call'

/** Exactly one key is set. The schema enforces it. */
export interface Action {
  goto?: string
  click?: Target
  fill?: Target & { value: string | number }
  select?: Target & { value: string | number }
  press?: Target & { key: string }
  mcp?: ToolCall
}
