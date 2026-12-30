import type { Matcher } from './matcher.js'
import type { Scalar } from './scalar.js'
import type { TextMatcher } from './text-matcher.js'

/** A response to a request that the page made during the step. */
export interface ResponseCheck {
  method?: string
  url: string | TextMatcher
  status?: Matcher | Scalar
  body?: Record<string, Matcher | Scalar>
}
