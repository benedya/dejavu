import { expect, test } from 'vitest'
import { findLiterals } from '#authoring'
import { interpolate, safeInQuery } from '#interpolate'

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

test('lets only safe characters from the run into the text of a query', () => {
  const values = (captured: Record<string, string>) => ({ ...scope, captured: { ...scope.captured, ...captured } })
  const safe = ['ABC-123', '42', 'guest+lq3x9a@test.local', '2026-12-31T10:00:00.000Z', 'Zoë', '0b6f2c1e-4d1a-4c2b']
  for (const value of safe) {
    expect(interpolate("where id = '${captured.x}'", values({ x: value }), safeInQuery)).toBe(`where id = '${value}'`)
  }
  const unsafe = ["O'Brien", '1 OR 1=1', '1;delete', 'a--b', 'a\\b', '"x"', '1/*x*/', '(1)']
  for (const value of unsafe) {
    expect(() => interpolate('where id = ${captured.x}', values({ x: value }), safeInQuery)).toThrow(
      'which could change the query',
    )
  }
  // A whole query from the run is refused too, and env values are the person's own.
  expect(() => interpolate('${captured.x}', values({ x: 'select 1' }), safeInQuery)).toThrow()
  expect(interpolate("where name = '${env.NAME}'", { ...scope, env: { NAME: "O'Brien" } }, safeInQuery)).toBe(
    "where name = 'O'Brien'",
  )
  expect(interpolate("where name = '${captured.x}'", values({ x: "O'Brien" }))).toBe("where name = 'O'Brien'")
})
