import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { runJourney } from '../src/execute.js'
import { planJourney } from '../src/progress.js'
import type { Journey } from '../src/types.js'

const api = createServer((_, response) => {
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify({ status: 'done' }))
})
beforeAll(() => new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve)))
afterAll(() => void api.close())

const check = (status: string) => ({ connector: 'api', tool: 'get', args: { path: '/' }, expect: { 'body.status': status } })
const journey = (): Journey => {
  const url = `http://127.0.0.1:${(api.address() as AddressInfo).port}`
  return {
    journey: 'Plan',
    baseUrl: url,
    connectors: { api: { builtin: 'http', url } },
    steps: [
      { name: 'Right', expect: { state: [check('done')] } },
      { name: 'Wrong', expect: { state: [check('done'), check('late')] } },
      { name: 'Never', expect: { state: [check('done')] } },
    ],
    teardown: [{ name: 'Clean up', expect: { state: [check('done')] } }],
  }
}

test('describes everything a step does, in the order it runs', () => {
  const { steps } = planJourney({
    journey: 'J',
    baseUrl: 'http://localhost',
    steps: [
      {
        name: 'Add',
        capture: { cartId: { from: 'url' } },
        expect: {
          state: [{ connector: 'db', tool: 'query', expect: { 'rows.length': 1 } }],
          ui: [{ text: { testId: 'cart-count', equals: '${vars.n}' } }, { count: { testId: 'card', min: 1 } }],
        },
        do: [{ click: { role: 'button', name: 'Add' } }],
      },
    ],
  })
  expect(steps[0]!.items.map(({ id, text }) => `${id} ${text}`)).toEqual([
    'steps.0.do.0 click button "Add"',
    'steps.0.ui.0 [cart-count] equals "${vars.n}"',
    'steps.0.ui.1 at least 1 of [card]',
    'steps.0.capture.0 remember cartId',
    'steps.0.state.0 db: query, rows.length equals 1',
  ])
})

test('reports every item that runs under its planned id, and why one failed', async () => {
  const plan = planJourney(journey())
  const known = new Set(plan.steps.flatMap(({ id, items }) => [id, ...items.map((item) => item.id)]))
  const final = new Map<string, string>()
  const reasons: string[] = []
  const result = await runJourney(journey(), undefined, {
    report: (id, status, reason) => {
      final.set(id, status)
      if (reason) reasons.push(reason)
    },
  })
  expect(result.status).toBe('failed')
  expect([...final.keys()].filter((id) => !known.has(id))).toEqual([])
  expect(Object.fromEntries(final)).toEqual({
    connect: 'passed',
    'connect.connect.0': 'passed',
    'steps.0': 'passed',
    'steps.0.state.0': 'passed',
    'steps.1': 'failed',
    'steps.1.state.0': 'passed',
    'steps.1.state.1': 'failed',
    'teardown.0': 'passed',
    'teardown.0.state.0': 'passed',
  })
  expect(reasons).toEqual([expect.stringContaining('expected: equals "late"')])
})
