import type { Action } from './action.js'
import type { BackendCheck } from './backend-check.js'
import type { Capture } from './capture.js'
import type { ToolCall } from './tool-call.js'
import type { UiCheck } from './ui-check.js'

export interface Step {
  name: string
  description?: string
  call?: ToolCall[]
  do?: Action[]
  expect?: { ui?: UiCheck[]; backend?: BackendCheck[] }
  capture?: Record<string, Capture>
}
