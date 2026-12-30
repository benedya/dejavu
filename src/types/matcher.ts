import type { Json } from './json.js'
import type { Scalar } from './scalar.js'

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
