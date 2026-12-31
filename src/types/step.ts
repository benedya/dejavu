import type { Action } from '#types/action'
import type { BackendCheck } from '#types/backend-check'
import type { Capture } from '#types/capture'
import type { ToolCall } from '#types/tool-call'
import type { UiCheck } from '#types/ui-check'

export interface Step {
  name: string
  description?: string
  call?: ToolCall[]
  do?: Action[]
  expect?: { ui?: UiCheck[]; backend?: BackendCheck[] }
  capture?: Record<string, Capture>
}
