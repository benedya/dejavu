import type { ResponseCheck } from '#types/response-check'
import type { Target } from '#types/target'
import type { TextMatcher } from '#types/text-matcher'
import type { ToolCall } from '#types/tool-call'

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
