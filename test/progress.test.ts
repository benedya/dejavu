import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { runJourney } from '../src/execute.js'
import { planJourney } from '../src/progress.js'
import type { Journey } from '../src/types/journey.js'

const api = createServer((_, response) => {
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify({ status: 'done' }))
})
beforeAll(() => new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve)))
afterAll(() => void api.close())

const check = (status: string) => ({
  connector: 'api',
  tool: 'get',
  args: { path: '/' },
  expect: { 'body.status': status },
})
const journey = (): Journey => {
  const url = `http://127.0.0.1:${(api.address() as AddressInfo).port}`
  return {
    name: 'Plan',
    baseUrl: url,
    connectors: { api: { builtin: 'http', url } },
    steps: [
      { name: 'Right', expect: { backend: [check('done')] } },
      { name: 'Wrong', expect: { backend: [check('done'), check('late')] } },
      { name: 'Never', expect: { backend: [check('done')] } },
    ],
    teardown: [{ name: 'Clean up', expect: { backend: [check('done')] } }],
  }
}

test('describes everything a step does, in the order it runs', () => {
  const { steps } = planJourney({
    name: 'J',
    baseUrl: 'http://localhost',
    steps: [
      {
        name: 'Add',
        capture: { cartId: { from: 'url' } },
        expect: {
          backend: [{ connector: 'db', tool: 'query', expect: { 'rows.length': 1 } }],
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
    'steps.0.capture.0 cartId',
    'steps.0.backend.0 db: query',
  ])
  expect(steps[0]!.items.at(-1)!.fields).toEqual([['rows.length', 'equals 1']])
})

test('lists each field that a response or an API check compares', () => {
  const { steps } = planJourney({
    name: 'J',
    baseUrl: 'http://localhost',
    steps: [
      {
        name: 'Pay',
        expect: {
          ui: [{ response: { method: 'POST', url: '/api/checkout', status: 201, body: { orderId: { gt: 0 } } } }],
          backend: [{ connector: 'api', tool: 'get', args: { path: '/api/products' }, expect: { status: 200 } }],
        },
      },
    ],
  })
  expect(steps[0]!.items.map(({ text, fields }) => ({ text, fields }))).toEqual([
    {
      text: 'response to POST /api/checkout',
      fields: [
        ['status', 'equals 201'],
        ['body.orderId', 'gt 0'],
      ],
    },
    { text: 'api: get /api/products', fields: [['status', 'equals 200']] },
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
      if (reason) {
        reasons.push(reason)
      }
    },
  })
  expect(result.status).toBe('failed')
  expect([...final.keys()].filter((id) => !known.has(id))).toEqual([])
  expect(Object.fromEntries(final)).toEqual({
    connect: 'passed',
    'connect.connect.0': 'passed',
    'steps.0': 'passed',
    'steps.0.backend.0': 'passed',
    'steps.1': 'failed',
    'steps.1.backend.0': 'passed',
    'steps.1.backend.1': 'failed',
    'teardown.0': 'passed',
    'teardown.0.backend.0': 'passed',
  })
  expect(reasons).toEqual([expect.stringContaining('expected: equals "late"')])
})
