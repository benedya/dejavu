import type { PlanStep } from '#types/plan-step'

export interface Plan {
  name: string
  description?: string
  steps: PlanStep[]
}
