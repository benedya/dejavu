import type { PlanItem } from './plan-item.js'

export interface PlanStep {
  id: string
  name: string
  description?: string
  items: PlanItem[]
}
