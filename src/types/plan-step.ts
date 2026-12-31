import type { PlanItem } from '#types/plan-item'

export interface PlanStep {
  id: string
  name: string
  description?: string
  items: PlanItem[]
}
