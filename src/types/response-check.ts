import type { Matcher } from '#types/matcher'
import type { Scalar } from '#types/scalar'
import type { TextMatcher } from '#types/text-matcher'

/** A response to a request that the page made during the step. */
export interface ResponseCheck {
  method?: string
  url: string | TextMatcher
  status?: Matcher | Scalar
  body?: Record<string, Matcher | Scalar>
}
