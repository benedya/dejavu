import { expect, test } from 'vitest'
import { InvalidJourney, parseJourney } from '../src/load.js'

const problems = (yaml: string): string[] => {
  try {
    parseJourney(yaml, 'x.journey.yaml')
    return []
  } catch (error) {
    if (error instanceof InvalidJourney) {
      return error.problems
    }
    throw error
  }
}
const page = 'connectors: { browser: { builtin: playwright } }\n'
const journey = (steps: string, rest = page) => `name: X\nbaseUrl: http://x\n${rest}steps:\n${steps}`

test('accepts a small journey', () => {
  expect(problems(journey('  - name: Open\n    do: [{ goto: / }]'))).toEqual([])
})

test.each([
  [
    'an unknown field, with its line',
    '  - name: A\n    doo: []',
    /^x\.journey\.yaml:6: steps\[0\]\.doo: unknown field$/,
  ],
  ['two actions in one', '  - name: A\n    do: [{ goto: /, click: { role: button } }]', /do\[0\]/],
  ['a target without a locator', '  - name: A\n    do: [{ click: { nth: 1 } }]', /exactly one of role, label/],
  ['a bad duration', '  - name: A\n    expect: { ui: [{ url: { equals: / }, within: 10 }] }', /within/],
  ['an empty step', '  - name: A', /does nothing/],
  ['an undefined variable', '  - name: A\n    do: [{ goto: "${vars.x}" }]', /vars\.x\} is not defined/],
  ['a capture used too early', '  - name: A\n    do: [{ goto: "${captured.x}" }]', /not captured before/],
  [
    'a text check without a rule',
    '  - name: A\n    expect: { ui: [{ text: { testId: a } }] }',
    /needs equals, contains, matches/,
  ],
  ['a bad regex', '  - name: A\n    expect: { ui: [{ url: { matches: "(" } }] }', /regular expression/i],
  [
    'a data change in a normal step',
    '  - name: A\n    call: [{ connector: db, tool: execute }]',
    /call: unknown field/,
  ],
])('rejects %s', (_, steps, message) => {
  expect(problems(journey(steps)).join('\n')).toMatch(message)
})

test('rejects a connector that is not listed', () => {
  const check = '  - name: A\n    expect: { backend: [{ connector: db, tool: query, expect: { rows.length: 1 } }] }'
  expect(problems(journey(check)).join()).toMatch('"db" is not listed in connectors')
  expect(
    problems(
      journey(check, 'connectors: { browser: { builtin: playwright }, db: { builtin: http, url: "http://x" } }\n'),
    ),
  ).toEqual([])
})

test('explains a bad connector without noise', () => {
  const rest = 'connectors: { db: { builtin: oracle, url: x } }\n'
  expect(problems(journey('  - name: A\n    do: [{ goto: / }]', rest)).join('\n')).toMatch('must be one of http')
})

test('tells an older journey the new names', () => {
  const old = journey(
    '  - name: A\n    expect: { backend: [{ source: db, tool: query, expect: { rowCount: 1 } }] }',
    'sources:\n  db: { builtin: http, url: http://x }\n',
  )
  expect(problems(old)).toEqual([
    'x.journey.yaml:4: sources: is now called connectors',
    'x.journey.yaml:7: steps[0].expect.backend[0].source: is now called connector',
  ])
})

test('asks a journey that acts on the page for a page connector', () => {
  expect(problems(journey('  - name: A\n    do: [{ goto: / }]', ''))).toEqual([
    'x.journey.yaml: needs a page connector, because Dejavu acts on the page through Playwright MCP. Add one, for example: connectors: { browser: { builtin: playwright } }',
  ])
  const two = 'connectors: { a: { builtin: playwright }, b: { builtin: playwright } }\n'
  expect(problems(journey('  - name: A\n    do: [{ goto: / }]', two)).join()).toMatch('has 2 page connectors')
})

test.each([
  ['postgres', 'postgres is no longer built in. Check the database through an MCP server such as OctoQuery'],
  ['mailpit', 'mailpit is no longer built in. Check emails through an MCP server for your mail system'],
])('points a journey that still uses the built-in %s to an MCP server', (builtin, message) => {
  const rest = `connectors: { browser: { builtin: playwright }, db: { builtin: ${builtin}, url: "x://x" } }\n`
  expect(problems(journey('  - name: A\n    do: [{ goto: / }]', rest))).toEqual([
    `x.journey.yaml:3: connectors.db.builtin: ${message}${builtin === 'postgres' ? ' (https://github.com/benedya/octoquery): db: { mcp: { url: "http://localhost:3100/mcp" } }' : ', added as { mcp: { command } } or { mcp: { url } }'}`,
  ])
})

test('takes baseUrl and connectors from the config, and lets a journey replace one by name', () => {
  const defaults = {
    baseUrl: 'http://app',
    connectors: { browser: { builtin: 'playwright' as const }, api: { builtin: 'http' as const, url: 'http://app' } },
  }
  const yaml =
    'name: X\nconnectors: { api: { builtin: http, url: "http://other" } }\nsteps:\n  - name: A\n    do: [{ goto: / }]\n'
  const journey = parseJourney(yaml, 'x.journey.yaml', defaults)
  expect(journey.baseUrl).toBe('http://app')
  expect(journey.connectors).toEqual({
    browser: { builtin: 'playwright' },
    api: { builtin: 'http', url: 'http://other' },
  })
  expect(() =>
    parseJourney('name: X\nsteps:\n  - name: A\n    do: [{ goto: / }]\n', 'x.journey.yaml', {
      connectors: defaults.connectors,
    }),
  ).toThrow('needs baseUrl, here or in dejavu/config.yaml')
})
