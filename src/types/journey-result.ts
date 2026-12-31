import type { StepResult } from '#types/step-result'

export interface JourneyResult {
  name: string
  description?: string
  runId: string
  status: 'passed' | 'failed'
  steps: StepResult[]
  /** A screenshot and a trace of the browser, when the journey failed. */
  files?: { name: 'screenshot' | 'trace'; path: string; contentType: string }[]
}
