import type { Mismatch } from '#types/mismatch'
import type { SeenResponse } from '#types/seen-response'
import type { ToolCall } from '#types/tool-call'

export interface Failure {
  message: string
  call?: ToolCall
  mismatches?: Mismatch[]
  result?: unknown
  /** The response a failed `response` check is about. */
  response?: SeenResponse
  attempts?: number
  elapsed?: number
}
