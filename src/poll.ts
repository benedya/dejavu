export function milliseconds(duration: string | undefined, fallback = 0): number {
  if (duration === undefined) {
    return fallback
  }
  const match = /^(\d+)(ms|s|m)$/.exec(duration)
  if (!match) {
    throw new Error(`"${duration}" is not a duration. Use a form like 500ms, 10s or 1m`)
  }
  return Number(match[1]) * { ms: 1, s: 1000, m: 60_000 }[match[2] as 'ms' | 's' | 'm']
}

export interface Polled<T> {
  value: T
  attempts: number
  elapsed: number
}

/** Tries until `done` accepts the value or the time is up. Always tries at least once. */
export async function poll<T>(
  attempt: () => Promise<T>,
  done: (value: T) => boolean,
  timeout: number,
  interval: number,
): Promise<Polled<T>> {
  const started = performance.now()
  for (let attempts = 1; ; attempts++) {
    const value = await attempt()
    const elapsed = performance.now() - started
    if (done(value) || elapsed >= timeout) {
      return { value, attempts, elapsed: Math.round(elapsed) }
    }
    // The last try lands on the deadline, so nothing that arrives in time is missed.
    await new Promise((resolve) => setTimeout(resolve, Math.min(interval, timeout - elapsed)))
  }
}
