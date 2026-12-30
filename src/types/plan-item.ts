import type { Kind } from './kind.js'

export interface PlanItem {
  id: string
  kind: Kind
  text: string
  /** The fields that a check compares, each with its rule, such as `status` and `equals 200`. */
  fields?: [path: string, rule: string][]
}
