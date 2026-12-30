import type { Matcher } from './matcher.js'

export type TextMatcher = Pick<Matcher, 'equals' | 'contains' | 'matches'>
