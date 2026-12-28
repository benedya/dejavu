import { describeMatcher } from './match.js'
import { describeRequest } from './response.js'
import type { Journey, BackendCheck, Step, ToolCall, UiCheck } from './types.js'
import { describeAction, describeTarget, describeToolCall } from './ui.js'

export type Kind = 'connect' | 'call' | 'do' | 'ui' | 'capture' | 'backend'
export type Status = 'running' | 'passed' | 'failed'

/** Told about every step and every part of it, by the ids that `planJourney` gives them. */
export type Report = (id: string, status: Status, reason?: string) => void

export interface PlanItem {
  id: string
  kind: Kind
  text: string
}
export interface PlanStep {
  id: string
  name: string
  description?: string
  items: PlanItem[]
}
export interface Plan {
  name: string
  description?: string
  steps: PlanStep[]
}

export const CONNECT = 'connect'
export const stepId = (phase: string, index: number) => `${phase}.${index}`
export const itemId = (step: string, kind: Kind, index: number) => `${step}.${kind}.${index}`

function describeCheck({ visible, hidden, text, count, url, response, mcp }: UiCheck): string {
  if (mcp) return describeToolCall(mcp)
  if (response) {
    const { status, body = {} } = response
    const parts = [
      status !== undefined && `status ${describeMatcher(status)}`,
      ...Object.entries(body).map(([path, matcher]) => `body.${path} ${describeMatcher(matcher)}`),
    ].filter(Boolean)
    return `response to ${describeRequest(response)}${parts.length ? `, ${parts.join(', ')}` : ''}`
  }
  if (visible) return `${describeTarget(visible)} is visible`
  if (hidden) return `${describeTarget(hidden)} is hidden`
  if (text) return `${describeTarget(text)} ${describeMatcher({ equals: text.equals, contains: text.contains, matches: text.matches })}`
  if (url) return `address ${describeMatcher(url)}`
  const { equals, min, max } = count!
  const amount = [
    equals !== undefined && `exactly ${equals}`,
    min !== undefined && `at least ${min}`,
    max !== undefined && `at most ${max}`,
  ].filter(Boolean)
  return `${amount.join(' and ')} of ${describeTarget(count!)}`
}

const describeCall = ({ connector, tool }: ToolCall) => `${connector}: ${tool}`
const describeBackend = (check: BackendCheck) =>
  `${describeCall(check)}, ${Object.entries(check.expect)
    .map(([path, matcher]) => `${path} ${describeMatcher(matcher)}`)
    .join(', ')}`

/** In the order in which `runStep` goes through them. Variables stay as written, so no secret is shown. */
function planItems(id: string, step: Step): PlanItem[] {
  const items = <T>(kind: Kind, list: T[] | undefined, describe: (item: T) => string): PlanItem[] =>
    (list ?? []).map((item, index) => ({ id: itemId(id, kind, index), kind, text: describe(item) }))
  return [
    ...items('call', step.call, describeCall),
    ...items('do', step.do, describeAction),
    ...items('ui', step.expect?.ui, describeCheck),
    ...items('capture', Object.keys(step.capture ?? {}), (name) => `remember ${name}`),
    ...items('backend', step.expect?.backend, describeBackend),
  ]
}

export function planJourney(journey: Journey): Plan {
  const connectors = Object.keys(journey.connectors ?? {})
  const connect: PlanStep = {
    id: CONNECT,
    name: 'Start the connectors',
    items: [{ id: itemId(CONNECT, 'connect', 0), kind: 'connect', text: connectors.join(', ') }],
  }
  const steps = (['setup', 'steps', 'teardown'] as const).flatMap((phase) =>
    (journey[phase] ?? []).map((step, index) => ({
      id: stepId(phase, index),
      name: phase === 'steps' ? step.name : `${phase}: ${step.name}`,
      ...(step.description && { description: step.description }),
      items: planItems(stepId(phase, index), step),
    })),
  )
  return {
    name: journey.name,
    ...(journey.description && { description: journey.description }),
    steps: connectors.length ? [connect, ...steps] : steps,
  }
}
