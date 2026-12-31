import type { Matcher } from '#types/matcher'
import type { Scalar } from '#types/scalar'
import type { ToolCall } from '#types/tool-call'

export interface BackendCheck extends ToolCall {
  expect: Record<string, Matcher | Scalar>
  within?: string
  capture?: Record<string, string>
}
