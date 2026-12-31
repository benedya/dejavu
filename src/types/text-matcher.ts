import type { Matcher } from '#types/matcher'

export type TextMatcher = Pick<Matcher, 'equals' | 'contains' | 'matches'>
