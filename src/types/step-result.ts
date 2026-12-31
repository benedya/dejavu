import type { Failure } from '#types/failure'
import type { Phase } from '#types/phase'

export interface StepResult {
  phase: Phase
  name: string
  description?: string
  status: 'passed' | 'failed' | 'not run'
  duration: number
  failures: Failure[]
}
