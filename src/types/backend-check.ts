import type { Matcher } from './matcher.js'
import type { Scalar } from './scalar.js'
import type { ToolCall } from './tool-call.js'

export interface BackendCheck extends ToolCall {
  expect: Record<string, Matcher | Scalar>
  within?: string
  capture?: Record<string, string>
}
