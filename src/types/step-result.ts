import type { Failure } from './failure.js'
import type { Phase } from './phase.js'

export interface StepResult {
  phase: Phase
  name: string
  description?: string
  status: 'passed' | 'failed' | 'not run'
  duration: number
  failures: Failure[]
}
