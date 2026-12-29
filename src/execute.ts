import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { Browser } from './browser.js'
import { assertTools, CALL_TIMEOUT, Connectors } from './connectors.js'
import { interpolate, refuseQuotes, type Scope } from './interpolate.js'
import { maskDeep, maskError, masker, maskFiles } from './mask.js'
import { compare, type Mismatch, readPath } from './match.js'
import { milliseconds, poll } from './poll.js'
import { CONNECT, itemId, type Kind, type Report, stepId } from './progress.js'
import { formatResponse, type SeenResponse } from './response.js'
import type { BackendCheck, Journey, Json, Step, ToolCall } from './types.js'
import { ACTION_TIMEOUT, describeAction, NAVIGATION_TIMEOUT, UI_CHECK_TIMEOUT } from './ui.js'

const STATE_POLL_INTERVAL = 500

export interface Failure {
  message: string
  call?: ToolCall
  mismatches?: Mismatch[]
  result?: unknown
  /** The response a failed `response` check is about. */
  response?: SeenResponse
  attempts?: number
  elapsed?: number
}

export type Phase = 'setup' | 'steps' | 'teardown'

export interface StepResult {
  phase: Phase
  name: string
  description?: string
  status: 'passed' | 'failed' | 'not run'
  duration: number
  failures: Failure[]
}

export interface JourneyResult {
  name: string
  description?: string
  runId: string
  status: 'passed' | 'failed'
  steps: StepResult[]
  /** A screenshot and a trace of the browser, when the journey failed. */
  files?: { name: 'screenshot' | 'trace'; path: string; contentType: string }[]
}

export class StepFailed extends Error {
  constructor(readonly failures: Failure[]) {
    super(failures.map(formatFailure).join('\n'))
    this.name = 'StepFailed'
  }
}

export interface Context {
  /** The page connector, when the journey has one. */
  browser?: Browser
  baseUrl: string
  scope: Scope
  connectors: Connectors
  /** Milliseconds to wait after each action, so a person can follow along. */
  delay?: number
  report?: Report
  /** Resolves when this action or check may start, so a person can pause the run. */
  gate?: (id: string) => Promise<void>
}

const show = (value: unknown, limit = 300) => {
  const text = value === undefined ? 'nothing' : JSON.stringify(value)
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

export function formatFailure(failure: Failure): string {
  const { message, call, mismatches = [], result, response, attempts, elapsed } = failure
  const lines = [message]
  if (call) {
    lines.push(`  call:     ${call.connector}.${call.tool} ${show(call.args ?? {}, 1000)}`)
  }
  for (const { path, expected, actual } of mismatches) {
    lines.push(
      `  ${path}`,
      `    expected: ${expected}`,
      `    actual:   ${typeof actual === 'string' ? actual : show(actual)}`,
    )
  }
  if (call && result !== undefined) {
    lines.push(`  result:   ${show(result, 1000)}`)
  }
  if (response) {
    lines.push(`  response: ${formatResponse(response).split('\n').join('\n    ')}`)
  }
  if (attempts && attempts > 1) {
    lines.push(`  tried ${attempts} times over ${((elapsed ?? 0) / 1000).toFixed(1)}s`)
  }
  return lines.join('\n')
}

export function createScope(journey: Pick<Journey, 'vars'>, env: Scope['env'] = process.env): Scope {
  const id = Date.now().toString(36) + randomBytes(3).toString('hex')
  const scope: Scope = { env, run: { id }, vars: {}, captured: {} }
  for (const [name, value] of Object.entries(journey.vars ?? {})) {
    scope.vars[name] = interpolate(value, scope)
  }
  return scope
}

/** Calls a verifier until it passes or `within` is over. Returns the failure, if any, and the last result. */
export async function runBackendCheck(
  { scope, connectors }: Pick<Context, 'scope' | 'connectors'>,
  raw: BackendCheck,
): Promise<{ result: unknown; failure?: Failure }> {
  const { connector, tool, expect } = interpolate({ ...raw, args: undefined }, scope)
  // A query written as text, as OctoQuery takes it, has no parameters, so this run's values go into the text itself.
  const args = Object.fromEntries(
    Object.entries(raw.args ?? {}).map(([name, value]) => [
      name,
      interpolate(value, scope, ['query', 'sql'].includes(name) ? refuseQuotes : undefined),
    ]),
  )
  const call: ToolCall = { connector, tool, args }
  connectors.assertUsable(call, 'check')

  const attempt = async (): Promise<{ result?: unknown; mismatches: Mismatch[]; error?: string }> => {
    try {
      const result = await connectors.call(call)
      return { result, mismatches: compare(result, expect) }
    } catch (error) {
      return { mismatches: [], error: (error as Error).message }
    }
  }
  const { value, attempts, elapsed } = await poll(
    attempt,
    ({ error, mismatches }) => !error && mismatches.length === 0,
    milliseconds(raw.within),
    STATE_POLL_INTERVAL,
  )
  const { result, mismatches, error } = value
  if (error) {
    return { result, failure: { message: `${connector}.${tool} failed: ${error}`, call, attempts, elapsed } }
  }
  if (mismatches.length) {
    return {
      result,
      failure: { message: `Backend "${connector}" is not as expected`, call, mismatches, result, attempts, elapsed },
    }
  }

  const captured: Record<string, Json> = {}
  for (const [name, path] of Object.entries(raw.capture ?? {})) {
    const found = readPath(result, path)
    if (found === undefined || found === null) {
      return { result, failure: { message: `Nothing to capture for "${name}" at ${path}`, call, result } }
    }
    captured[name] = found as Json
  }
  Object.assign(scope.captured, captured)
  return { result }
}

/** Order inside a step: calls, actions, page checks, page captures, backend checks. */
export async function runStep(context: Context, step: Step, id = ''): Promise<void> {
  const { browser: found, baseUrl, scope, connectors, delay = 0, report = () => {}, gate } = context
  const browser = () => {
    if (!found) {
      throw new Error('This journey has no page connector, such as browser: { builtin: playwright }')
    }
    return found
  }
  const pause = async () => {
    if (delay) {
      await sleep(delay)
    }
  }
  // Checks often pass at once, so someone who follows along gets a moment to see each of them.
  const beat = async () => {
    if (delay) {
      await sleep(Math.min(delay / 4, 400))
    }
  }
  const track = async (kind: Kind, index: number, run: () => Promise<Failure | undefined>) => {
    const item = itemId(id, kind, index)
    await gate?.(item)
    report(item, 'running')
    const failure = await run()
    if (failure) {
      report(item, 'failed', formatFailure(failure))
    } else {
      report(item, 'passed')
    }
    return failure
  }
  const attempt = async (kind: Kind, index: number, what: string, run: () => Promise<unknown>) => {
    const failure = await track(kind, index, () =>
      run().then(
        () => undefined,
        (error: Error) => ({ message: `${what}: ${error.message}` }),
      ),
    )
    if (failure) {
      throw new StepFailed([failure])
    }
  }

  for (const [index, raw] of (step.call ?? []).entries()) {
    await attempt('call', index, `${raw.connector}.${raw.tool}`, async () => connectors.call(interpolate(raw, scope)))
  }
  // A response check sees the responses to the requests made from here on, so it listens before the actions.
  const listens = (step.expect?.ui ?? []).some((check) => check.response)
  if (listens) {
    await browser().listen()
  }
  try {
    for (const [index, raw] of (step.do ?? []).entries()) {
      await attempt('do', index, describeAction(raw), async () => browser().act(interpolate(raw, scope), baseUrl))
      await pause()
    }
    if (!step.do?.length) {
      await pause()
    }

    // Every check in a group runs, so one failure does not hide the next.
    const uiFailures: Failure[] = []
    for (const [index, raw] of (step.expect?.ui ?? []).entries()) {
      const failure = await track('ui', index, async () => {
        await beat()
        const { mismatches, attempts, elapsed, ...found } = await browser().check(interpolate(raw, scope))
        return mismatches.length
          ? { message: 'Page is not as expected', mismatches, ...found, attempts, elapsed }
          : undefined
      })
      if (failure) {
        uiFailures.push(failure)
      }
    }
    if (uiFailures.length) {
      throw new StepFailed(uiFailures)
    }

    for (const [index, [name, raw]] of Object.entries(step.capture ?? {}).entries()) {
      await attempt('capture', index, `capture ${name}`, async () => {
        scope.captured[name] = await browser().capture(interpolate(raw, scope))
      })
    }

    const stateFailures: Failure[] = []
    for (const [index, raw] of (step.expect?.backend ?? []).entries()) {
      const failure = await track('backend', index, async () => {
        await beat()
        try {
          return (await runBackendCheck(context, raw)).failure
        } catch (error) {
          return { message: (error as Error).message }
        }
      })
      if (failure) {
        stateFailures.push(failure)
      }
    }
    if (stateFailures.length) {
      throw new StepFailed(stateFailures)
    }
  } finally {
    if (listens) {
      await browser().stopListening()
    }
  }
}

/** The longest a journey can take when every wait runs out, so a test timeout only fires on a hang. */
export function timeBudget(journey: Journey): number {
  const steps = [...(journey.setup ?? []), ...journey.steps, ...(journey.teardown ?? [])]
  const perStep = steps.map((step) => {
    const actions = (step.do ?? []).map((action) => (action.goto === undefined ? ACTION_TIMEOUT : NAVIGATION_TIMEOUT))
    const ui = (step.expect?.ui ?? []).map((check) => milliseconds(check.within, UI_CHECK_TIMEOUT))
    const captures = Object.keys(step.capture ?? {}).map(() => 2 * UI_CHECK_TIMEOUT)
    const backend = (step.expect?.backend ?? []).map((check) => milliseconds(check.within) + CALL_TIMEOUT)
    const calls = (step.call ?? []).map(() => CALL_TIMEOUT)
    return [...actions, ...ui, ...captures, ...backend, ...calls].reduce((sum, time) => sum + time, 0)
  })
  const connectors = Object.keys(journey.connectors ?? {}).length * 60_000
  return 60_000 + connectors + perStep.reduce((sum, time) => sum + time, 0)
}

type Wrap = (name: string, run: () => Promise<void>) => Promise<void>

export interface RunJourneyOptions extends Pick<Context, 'delay' | 'report' | 'gate'> {
  /** Show the browser of the page connector. */
  headed?: boolean
  /** Where to keep what the page connector writes, and the screenshot and trace of a failure. */
  outputDir?: string
  /** Values to show as *** everywhere, such as passwords. */
  secrets?: string[]
}

/** Runs a whole journey. Never throws for a failed step: the result says what happened. */
export async function runJourney(
  journey: Journey,
  wrapStep: Wrap = (_, run) => run(),
  { delay = 0, report: reportItem = () => {}, gate, headed = false, outputDir, secrets = [] }: RunJourneyOptions = {},
): Promise<JourneyResult> {
  const scope = createScope(journey)
  // Secrets never reach the console, the reports, the panel or the files the browser writes.
  const mask = masker(secrets)
  const wrap: Wrap = (name, run) => wrapStep(name, () => run().catch((error) => Promise.reject(maskError(error, mask))))
  const report: Report = (id, status, message) =>
    reportItem(id, status, message === undefined ? message : mask(message))
  const connectors = new Connectors({ headed, outputDir: outputDir && join(outputDir, 'playwright-mcp') })
  let browser: Browser | undefined
  const files: NonNullable<JourneyResult['files']> = []
  const { name, description } = journey
  const steps: StepResult[] = (['setup', 'steps', 'teardown'] as const).flatMap((phase) =>
    (journey[phase] ?? []).map((step) => ({
      phase,
      name: step.name,
      description: step.description,
      status: 'not run' as const,
      duration: 0,
      failures: [],
    })),
  )

  const run = async (phase: Phase, context: Context): Promise<boolean> => {
    const results = steps.filter((step) => step.phase === phase)
    for (const [index, step] of (journey[phase] ?? []).entries()) {
      const result = results[index]!
      const id = stepId(phase, index)
      const started = performance.now()
      report(id, 'running')
      try {
        await wrap(phase === 'steps' ? step.name : `${phase}: ${step.name}`, () => runStep(context, step, id))
        result.status = 'passed'
      } catch (error) {
        result.status = 'failed'
        result.failures = error instanceof StepFailed ? error.failures : [{ message: (error as Error).message }]
      }
      result.duration = Math.round(performance.now() - started)
      report(id, result.status === 'passed' ? 'passed' : 'failed')
      // One failed cleanup must not stop the others.
      if (result.status === 'failed' && phase !== 'teardown') {
        return false
      }
    }
    return results.every((result) => result.status === 'passed')
  }

  let passed = false
  try {
    report(CONNECT, 'running')
    report(itemId(CONNECT, 'connect', 0), 'running')
    await wrap('Start the connectors', async () => {
      await Promise.all(
        Object.entries(journey.connectors ?? {}).map(([name, connector]) =>
          connectors.add(name, interpolate(connector, scope)),
        ),
      )
      assertTools(journey, connectors)
      if (connectors.page) {
        browser = new Browser(connectors, connectors.page)
      }
      // Only for whoever looks at it later, so never a reason to fail.
      if (browser && outputDir) {
        await browser.startTrace().catch(() => {})
      }
      if (browser && delay) {
        browser.showActions(delay)
      }
    })
    const context = {
      browser,
      baseUrl: interpolate(journey.baseUrl ?? '', scope),
      scope,
      connectors,
      delay,
      report,
      gate,
    }
    report(itemId(CONNECT, 'connect', 0), 'passed')
    report(CONNECT, 'passed')
    passed = (await run('setup', context)) && (await run('steps', context))
    passed = (await run('teardown', context)) && passed
  } catch (error) {
    report(itemId(CONNECT, 'connect', 0), 'failed', (error as Error).message)
    report(CONNECT, 'failed')
    steps.unshift({
      phase: 'setup',
      name: 'Start the connectors',
      status: 'failed',
      duration: 0,
      failures: [{ message: (error as Error).message }],
    })
  } finally {
    if (browser && outputDir && !passed) {
      mkdirSync(outputDir, { recursive: true })
      const screenshot = join(outputDir, 'failure.png')
      await browser.screenshot(screenshot).then(
        () => files.push({ name: 'screenshot', path: screenshot, contentType: 'image/png' }),
        () => {},
      )
      await browser.stopTrace(join(outputDir, 'trace.zip')).then(
        (trace) => trace && files.push({ name: 'trace', path: trace, contentType: 'application/zip' }),
        () => {},
      )
    }
    await connectors.close()
    if (outputDir && secrets.length && existsSync(outputDir)) {
      for (const file of maskFiles(outputDir, mask)) {
        console.warn(`Could not mask secrets in ${file}`)
      }
    }
  }
  const status = passed ? 'passed' : 'failed'
  return maskDeep({ name, description, runId: scope.run.id, status, steps, ...(files.length && { files }) }, mask)
}
