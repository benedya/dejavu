import type { PlanStep } from './plan-step.js'

export interface Plan {
  name: string
  description?: string
  steps: PlanStep[]
}
