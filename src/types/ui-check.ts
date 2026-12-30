import type { ResponseCheck } from './response-check.js'
import type { Target } from './target.js'
import type { TextMatcher } from './text-matcher.js'
import type { ToolCall } from './tool-call.js'

/** Exactly one check is set, plus an optional `within`. */
export interface UiCheck {
  visible?: Target
  hidden?: Target
  text?: Target & TextMatcher
  count?: Target & { equals?: number; min?: number; max?: number }
  url?: TextMatcher
  response?: ResponseCheck
  mcp?: ToolCall
  within?: string
}
