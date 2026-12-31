import type { Json } from '#types/json'
import type { Scalar } from '#types/scalar'

export interface Matcher {
  equals?: Json
  contains?: Scalar
  matches?: string
  count?: number
  exists?: true
  absent?: true
  gt?: number | string
  lt?: number | string
}
