import { expect, test } from 'vitest'
import { findLiterals } from '../src/authoring.js'
import { interpolate, refuseQuotes } from '../src/interpolate.js'

const scope = {
  env: { SET: 'yes', EMPTY: '' },
  run: { id: 'r1' },
  vars: { email: 'guest+r1@test.local' },
  captured: { orderId: 7, sku: 'ABC-123' },
}

test('replaces variables and keeps the type of a whole value', () => {
  expect(interpolate({ a: ['${captured.orderId}', '#${captured.orderId}'], b: '${vars.email}' }, scope)).toEqual({
    a: [7, '#7'],
    b: 'guest+r1@test.local',
  })
})

test('uses env defaults, also for an empty value', () => {
  expect(interpolate('${env.SET:-no} ${env.EMPTY:-http://x:1/} ${env.NONE:-d}', scope)).toBe('yes http://x:1/ d')
})

test('leaves SQL parameters and escaped variables alone', () => {
  expect(interpolate('id = $1 and x = $${vars.email}', scope)).toBe('id = $1 and x = ${vars.email}')
})

test('fails on unknown and malformed variables', () => {
  expect(() => interpolate('${captured.nope}', scope)).toThrow('has no value')
  expect(() => interpolate('${orderId}', scope)).toThrow('is not a variable')
})

test('finds literals that only work in this run', () => {
  expect(findLiterals({ q: 'to:guest+r1@test.local' }, scope).certain).toHaveLength(1)
  expect(findLiterals({ sku: 'ABC-123' }, scope).certain).toHaveLength(1)
  expect(findLiterals({ count: 7 }, scope)).toMatchObject({ certain: [], possible: [expect.any(String)] })
  expect(findLiterals({ q: '${vars.email}', n: 17 }, scope)).toEqual({ certain: [], possible: [] })
})

test('keeps a value with a quote out of the text of a query', () => {
  const quoted = { ...scope, captured: { ...scope.captured, name: "O'Brien" } }
  expect(interpolate("where id = '${captured.sku}'", quoted, refuseQuotes)).toBe("where id = 'ABC-123'")
  expect(() => interpolate("where name = '${captured.name}'", quoted, refuseQuotes)).toThrow(
    '${captured.name} is "O\'Brien", which has a quote or backslash',
  )
  expect(interpolate('${captured.name}', quoted, refuseQuotes)).toBe("O'Brien") // A whole value is not text in a query.
  expect(interpolate("where name = '${captured.name}'", quoted)).toBe("where name = 'O'Brien'")
})
