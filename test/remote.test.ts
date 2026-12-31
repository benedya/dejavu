import { existsSync, mkdtempSync, statSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { parse } from 'yaml'
import { resolveConfig } from '#config'
import { assertAllowed, loadToken, startRemoteServer } from '#remote'
import type { Journey } from '#types/journey'

// A journey as it arrives over HTTP, before the config fills in the app and the connectors.
const journey = (steps: string, top = '') => parse(`name: X\n${top}steps:\n  - name: A\n    ${steps}`) as Journey

test('accepts a journey that only has steps', () => {
  expect(() => assertAllowed(journey('do: [{ goto: "/orders/1?a=b" }, { goto: / }]'))).not.toThrow()
})

test.each([
  ['a connector of its own', journey('do: [{ goto: / }]', 'connectors: { x: { mcp: { command: sh } } }\n')],
  ['another app', journey('do: [{ goto: / }]', 'baseUrl: http://example.com\n')],
  [
    'a direct call to the browser',
    journey('do: [{ mcp: { connector: browser, tool: browser_evaluate, args: { function: "() => 1" } } }]'),
  ],
  [
    'a direct call to the browser in a page check',
    journey('expect: { ui: [{ mcp: { connector: browser, tool: browser_evaluate, args: {} } }] }'),
  ],
  [
    'a direct call to the browser in a capture',
    journey('capture: { x: { from: mcp, call: { connector: browser, tool: browser_evaluate, args: {} } } }'),
  ],
  ['setup', journey('do: [{ goto: / }]', 'setup: [{ name: S, do: [{ goto: / }] }]\n')],
  ['an environment variable in a step', journey('do: [{ goto: "/${env.HOME}" }]')],
  ['an environment variable in vars', journey('do: [{ goto: / }]', 'vars: { x: "${env.HOME}" }\n')],
  ...[
    'file:///etc/passwd',
    'http://example.com',
    '//example.com',
    '/\\\\example.com',
    '/\\t/example.com',
    'catalog',
  ].map((path) => [`goto ${path}`, journey(`do: [{ goto: "${path}" }]`)] as const),
])('refuses %s', (_, candidate) => {
  expect(() => assertAllowed(candidate)).toThrow()
})

const folder = mkdtempSync(join(tmpdir(), 'dejavu-'))
const token = loadToken(join(folder, 'secret', 'token'))
let server: Awaited<ReturnType<typeof startRemoteServer>>
let url: string

beforeAll(async () => {
  const config = resolveConfig(join(folder, 'dejavu', 'config.yaml'), {
    baseUrl: 'http://127.0.0.1:1',
    connectors: { browser: { builtin: 'playwright' }, api: { builtin: 'http', url: 'http://127.0.0.1:1' } },
  })
  server = await startRemoteServer({ config, token, port: 0 })
  url = `http://127.0.0.1:${(server.http.address() as AddressInfo).port}`
})
afterAll(() => server.close())

const send = (method: string, params: object, authorization?: string, path = '/mcp') =>
  fetch(url + path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(authorization && { authorization }),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })

test('keeps one private token', () => {
  expect(loadToken(join(folder, 'secret', 'token'))).toBe(token)
  expect(statSync(join(folder, 'secret', 'token')).mode & 0o777).toBe(0o600)
})

test('answers only with the token', async () => {
  expect((await send('tools/list', {})).status).toBe(401)
  expect((await send('tools/list', {}, `Bearer ${token}x`)).status).toBe(401)
  expect((await send('tools/list', {}, undefined, '/.well-known/oauth-protected-resource')).status).toBe(404)
  for (const value of [token, `Bearer ${token}`]) {
    const { result } = (await (await send('tools/list', {}, value)).json()) as any
    expect(result.tools.map((tool: any) => tool.name)).toEqual(['get_started', 'run_check', 'save_journey'])
  }
})

const call = async (name: string, args: object) => {
  const response = await send('tools/call', { name, arguments: args }, token)
  return ((await response.json()) as any).result as { isError?: boolean; content: { text: string }[] }
}

test('cannot change data, leave the folder or choose connectors', async () => {
  const write = await call('run_check', {
    call: { connector: 'api', tool: 'request', args: { method: 'POST', path: '/' } },
  })
  expect(write).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('can change data') }] })

  const yaml = 'name: X\nsteps: [{ name: A, do: [{ goto: / }] }]\n'
  for (const file of ['../x.journey.yaml', 'a/b.journey.yaml', 'x.yaml']) {
    expect((await call('save_journey', { file, yaml, overwrite: true })).isError).toBe(true)
  }
  const own = await call('save_journey', {
    file: 'x.journey.yaml',
    yaml: `connectors: { x: { mcp: { command: sh } } }\n${yaml}`,
  })
  expect(own).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('Leave connectors out') }] })
  expect(existsSync(join(folder, 'journeys', 'x.journey.yaml'))).toBe(false)
})
