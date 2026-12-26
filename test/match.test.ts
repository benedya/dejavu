import { expect, test } from 'vitest'
import { compare, mismatch, readPath } from '../src/match.js'

const result = { rows: [{ id: 12, status: 'pending', note: null, tags: ['a', 'b'] }] }

test('reads paths', () => {
  expect(readPath(result, 'rows[0].status')).toBe('pending')
  expect(readPath(result, 'rows.length')).toBe(1)
  expect(readPath(result, 'rows[3].status')).toBeUndefined()
  expect(readPath([{ a: 1 }], '[0].a')).toBe(1)
  expect(readPath(result, '$')).toBe(result)
  expect(() => readPath(result, 'rows[x]')).toThrow('not a valid path')
})

test.each([
  [12, '12', true],
  [12, { equals: '13' }, false],
  [null, null, true],
  [undefined, null, false],
  ['Order confirmed: #7', { contains: 'confirmed', matches: '#\\d+$' }, true],
  [undefined, { contains: 'undefined' }, false],
  [['a', 'b'], { contains: 'b', count: 2 }, true],
  [0, { exists: true }, true],
  [null, { absent: true }, true],
  [5, { gt: 4, lt: '6' }, true],
  [null, { lt: 1 }, false],
  ['', { lt: 1 }, false],
] as const)('%j against %j is %j', (actual, matcher, passes) => {
  expect(mismatch(actual, matcher as never) === null).toBe(passes)
})

test('reports what was expected and found', () => {
  expect(compare(result, { 'rows[0].status': 'confirmed', 'rows[0].id': 12 })).toEqual([
    { path: 'rows[0].status', expected: 'equals "confirmed"', actual: 'pending' },
  ])
})
