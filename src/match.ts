import { isDeepStrictEqual } from 'node:util'
import type { Json } from './types/json.js'
import type { Matcher } from './types/matcher.js'
import type { Mismatch } from './types/mismatch.js'
import type { Scalar } from './types/scalar.js'

const PATH = /\.?([^.[\]]+)|\[(\d+)\]/y

/** Reads `rows[0].status` from a value. `$` is the value itself; a missing part gives undefined. */
export function readPath(value: unknown, path: string): unknown {
  if (path === '$') {
    return value
  }
  let current = value
  PATH.lastIndex = 0
  while (PATH.lastIndex < path.length) {
    const part = PATH.exec(path)
    if (!part) {
      throw new Error(`"${path}" is not a valid path. Use a form like rows[0].status`)
    }
    const key = part[1] ?? part[2]!
    if (current === null || current === undefined) {
      current = undefined
    } else if (key === 'length' && (Array.isArray(current) || typeof current === 'string')) {
      current = current.length
    } else {
      current = Object.hasOwn(Object(current), key) ? (current as Record<string, unknown>)[key] : undefined
    }
  }
  return current
}

const isPlain = (value: unknown) => ['string', 'number', 'boolean'].includes(typeof value)

/** YAML, captures and SQL drivers disagree on 12 and "12", so plain values are compared as text. */
export function isEqual(actual: unknown, expected: unknown): boolean {
  if (isPlain(actual) && isPlain(expected)) {
    return String(actual) === String(expected)
  }
  return isDeepStrictEqual(actual, expected)
}

function toNumber(value: unknown): number {
  if (typeof value === 'number') {
    return value
  }
  return typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
}

const rules: { [K in keyof Matcher]-?: (actual: unknown, expected: never) => boolean } = {
  equals: isEqual,
  contains: (actual, expected: Scalar) =>
    Array.isArray(actual)
      ? actual.some((item) => isEqual(item, expected))
      : isPlain(actual) && String(actual).includes(String(expected)),
  matches: (actual, expected: string) => isPlain(actual) && new RegExp(expected).test(String(actual)),
  count: (actual, expected: number) => Array.isArray(actual) && actual.length === expected,
  exists: (actual) => actual !== undefined && actual !== null,
  absent: (actual) => actual === undefined || actual === null,
  gt: (actual, expected: Json) => toNumber(actual) > toNumber(expected),
  lt: (actual, expected: Json) => toNumber(actual) < toNumber(expected),
}

const asRules = (matcher: Matcher | Scalar): [string, unknown][] =>
  Object.entries(matcher !== null && typeof matcher === 'object' ? matcher : { equals: matcher }).filter(
    ([, expected]) => expected !== undefined,
  )
const describeRules = (all: [string, unknown][]) =>
  all
    .map(([rule, expected]) => (expected === true && rule !== 'equals' ? rule : `${rule} ${JSON.stringify(expected)}`))
    .join(' and ')

/** The matcher in words, such as `equals 1`. */
export const describeMatcher = (matcher: Matcher | Scalar): string => describeRules(asRules(matcher))

/** Returns what the value should have been, or null when it matches. A bare value means `equals`. */
export function mismatch(actual: unknown, matcher: Matcher | Scalar): string | null {
  const failed = asRules(matcher).filter(([rule, expected]) => !rules[rule as keyof Matcher](actual, expected as never))
  return failed.length === 0 ? null : describeRules(failed)
}

export function compare(result: unknown, expect: Record<string, Matcher | Scalar>): Mismatch[] {
  return Object.entries(expect).flatMap(([path, matcher]) => {
    const actual = readPath(result, path)
    const expected = mismatch(actual, matcher)
    return expected === null ? [] : [{ path, expected, actual }]
  })
}
