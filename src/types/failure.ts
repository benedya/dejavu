import type { Mismatch } from './mismatch.js'
import type { SeenResponse } from './seen-response.js'
import type { ToolCall } from './tool-call.js'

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
