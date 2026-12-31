import type { Json } from '#types/json'
import type { Scope } from '#types/scope'

export interface Reference {
  space: string
  key: string
  fallback?: string
}

// ${space.key}, ${env.KEY:-fallback}, and $${ for a literal ${
const REFERENCE = /\$\$\{|\$\{([^}]*)\}/g
const INSIDE = /^(env|run|vars|captured)\.([A-Za-z_][A-Za-z0-9_]*)(?::-(.*))?$/

function parse(inside: string): Reference {
  const match = INSIDE.exec(inside.trim())
  if (!match) {
    throw new Error(`"\${${inside}}" is not a variable. Use env.X, run.id, vars.x or captured.x`)
  }
  const [, space, key, fallback] = match as unknown as [string, string, string, string?]
  if (fallback !== undefined && space !== 'env') {
    throw new Error(`Only env variables can have a default: \${${inside}}`)
  }
  return { space, key, fallback }
}

function resolve(reference: Reference, scope: Scope): Json {
  const { space, key, fallback } = reference
  const values = scope[space as keyof Scope] as Record<string, Json | undefined>
  let value = Object.hasOwn(values, key) ? values[key] : undefined
  if (space === 'env' && fallback !== undefined && !value) {
    value = fallback
  }
  if (value === undefined) {
    throw new Error(`\${${space}.${key}} has no value`)
  }
  return value
}

/** Is told of each variable that goes into a longer text, and may refuse it by throwing. */
export type Guard = (reference: Reference, text: string) => void

/** Replaces variables everywhere in a value. A string that is only one variable keeps the variable's type. */
export function interpolate<T>(value: T, scope: Scope, guard?: Guard): T {
  if (typeof value === 'string') {
    const whole = /^\$\{([^}]*)\}$/.exec(value)
    if (whole) {
      const reference = parse(whole[1]!)
      const resolved = resolve(reference, scope)
      guard?.(reference, typeof resolved === 'object' ? JSON.stringify(resolved) : String(resolved))
      return resolved as T
    }
    return value.replace(REFERENCE, (_token, inside?: string) => {
      if (inside === undefined) {
        return '${'
      }
      const reference = parse(inside)
      const resolved = resolve(reference, scope)
      const text = typeof resolved === 'object' ? JSON.stringify(resolved) : String(resolved)
      guard?.(reference, text)
      return text
    }) as T
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolate(item, scope, guard)) as T
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, interpolate(item, scope, guard)])) as T
  }
  return value
}

/**
 * For a tool that takes the whole query as text, such as OctoQuery's SQL tools. A value that the run produced, from the
 * page or from vars, goes into that text as it is, so it may hold only characters that cannot change the query: letters,
 * digits and @ . _ + : and a single -. That still fits ids, emails, dates and codes such as ABC-123.
 */
const SAFE_IN_QUERY = /^(?:[\p{L}\p{N}@._+:]|-(?!-))*$/u

export const safeInQuery: Guard = ({ space, key }, text) => {
  if (space !== 'captured' && space !== 'vars') {
    return
  }
  if (!SAFE_IN_QUERY.test(text)) {
    throw new Error(
      `\${${space}.${key}} is ${JSON.stringify(text.slice(0, 100))}, which could change the query. In a query, a captured value or var may hold only letters, digits and @ . _ + : -. Capture just the part you need, for example with regex`,
    )
  }
}

/** Every variable used anywhere in a value. Throws on one that is malformed. */
export function references(value: unknown): Reference[] {
  if (typeof value === 'string') {
    return [...value.matchAll(REFERENCE)].filter((match) => match[1] !== undefined).map((match) => parse(match[1]!))
  }
  if (value && typeof value === 'object') {
    return Object.values(value).flatMap(references)
  }
  return []
}
