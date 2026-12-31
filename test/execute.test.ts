import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { Connectors } from '#connectors'
import { createScope, runBackendCheck, runStep } from '#execute'

let calls = 0
const api = createServer((_request, response) => {
  calls++
  response.setHeader('content-type', 'application/json')
  response.end(JSON.stringify({ status: calls >= 3 ? 'done' : 'pending', id: 41 }))
})
const connectors = new Connectors()
const scope = createScope({ vars: { email: 'a+${run.id}@test.local' } })
const check = { connector: 'api', tool: 'get', args: { path: '/job' }, expect: { 'body.status': 'done' } }

beforeAll(async () => {
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve))
  await connectors.add('api', { builtin: 'http', url: `http://127.0.0.1:${(api.address() as AddressInfo).port}` })
})
afterAll(async () => {
  await connectors.close()
  api.close()
})

test('checks once without within, and retries with it', async () => {
  calls = 0
  const once = await runBackendCheck({ scope, connectors }, check)
  expect(once.failure).toMatchObject({ attempts: 1, mismatches: [{ path: 'body.status', actual: 'pending' }] })

  const retried = await runBackendCheck(
    { scope, connectors },
    { ...check, within: '5s', capture: { jobId: 'body.id' } },
  )
  expect(retried.failure).toBeUndefined()
  expect(scope.captured.jobId).toBe(41)
})

test('refuses a tool that can change data, and one that does not exist', async () => {
  await expect(runBackendCheck({ scope, connectors }, { ...check, tool: 'request' })).rejects.toThrow('can change data')
  await expect(runBackendCheck({ scope, connectors }, { ...check, tool: 'nope' })).rejects.toThrow(
    'It has: get, request',
  )
})

test('keeps a value from the page that could change a query out of a backend check and a call', async () => {
  const page = createScope({})
  page.captured.id = '1 OR 1=1'
  const query = { connector: 'api', tool: 'get', args: { path: '/job', query: 'where id = ${captured.id}' } }
  await expect(runBackendCheck({ scope: page, connectors }, { ...query, expect: {} })).rejects.toThrow(
    'could change the query',
  )
  await expect(
    runStep({ scope: page, connectors, baseUrl: 'http://127.0.0.1' }, { name: 'S', call: [query] }),
  ).rejects.toThrow('could change the query')
})

test('talks to an external MCP server over stdio', async () => {
  const command = { command: process.execPath, args: [fileURLToPath(new URL('./plain-server.js', import.meta.url))] }
  await connectors.add('ext', { mcp: command })
  const { failure } = await runBackendCheck(
    { scope, connectors },
    { connector: 'ext', tool: 'rows', expect: { '[0].status': 'pending' } },
  )
  expect(failure).toBeUndefined()
})

test('shows why an external server did not start', async () => {
  const command = { command: process.execPath, args: ['-e', 'console.error("no database"); process.exit(1)'] }
  await expect(connectors.add('bad', { mcp: command })).rejects.toThrow(/"bad" did not start[\s\S]*no database/)
})

test('gives each run its own values', () => {
  const vars = { email: 'a+${run.id}@test.local' }
  expect(createScope({ vars }).vars.email).not.toBe(createScope({ vars }).vars.email)
})
