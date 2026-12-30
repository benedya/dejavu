import { expect, test } from 'vitest'
import { formatResponse, judgeResponse } from '../src/response.js'
import type { SeenResponse } from '../src/types/seen-response.js'

const seen: SeenResponse[] = [
  { method: 'GET', url: 'http://app.test/api/cart?x=1', status: 200, body: { count: 0 } },
  { method: 'POST', url: 'http://app.test/api/checkout', status: 500, body: { error: 'down' } },
  { method: 'POST', url: 'http://app.test/api/checkout', status: 201, body: { order: { status: 'confirmed' } } },
]

test('passes when any matching response fits', () => {
  expect(
    judgeResponse({ method: 'POST', url: '/api/checkout', status: 201, body: { 'order.status': 'confirmed' } }, seen),
  ).toEqual([])
  expect(judgeResponse({ url: '/api/cart' }, seen)).toEqual([])
  expect(judgeResponse({ method: 'get', url: { contains: 'x=1' }, status: { lt: 400 } }, seen)).toEqual([])
})

test('names only the fields that do not fit', () => {
  expect(judgeResponse({ method: 'POST', url: '/api/checkout', status: 202 }, seen)).toEqual([
    { path: 'POST /api/checkout status', expected: 'equals 202', actual: 201 },
  ])
  expect(judgeResponse({ url: '/api/cart', body: { count: 1 } }, seen)).toEqual([
    { path: 'a request to /api/cart body.count', expected: 'equals 1', actual: 0 },
  ])
})

test('says when no such request was sent, and what was', () => {
  expect(judgeResponse({ method: 'GET', url: '/api/orders' }, seen)).toEqual([
    { path: 'GET /api/orders', expected: 'a response', actual: 'none was sent. Sent: GET /api/cart?x=1 200' },
  ])
  expect(judgeResponse({ method: 'DELETE', url: '/api/cart' }, seen)[0]!.actual).toBe('none was sent')
  expect(judgeResponse({ url: '/a' }, null)[0]!.actual).toBe('the page was not being watched')
})

test('shows the response of a failure readably, without secret-looking values, and cut when long', () => {
  const text = formatResponse({
    method: 'POST',
    url: 'http://app.test/api/session?x=1',
    status: 200,
    body: { user: { email: 'a@b.test', token: 'abc' }, items: [{ password: 'p' }] },
  })
  expect(text).toBe(
    'POST /api/session?x=1 200\n{\n  "user": {\n    "email": "a@b.test",\n    "token": "***"\n  },\n  "items": [\n    {\n      "password": "***"\n    }\n  ]\n}',
  )
  expect(formatResponse({ method: 'GET', url: 'http://app.test/', status: 204, body: null })).toBe(
    'GET / 204\n(no body)',
  )
  expect(formatResponse({ method: 'GET', url: 'http://app.test/', status: 200, body: 'x'.repeat(2500) })).toContain(
    '… cut, 2,500 characters in all',
  )
})
