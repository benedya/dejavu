import { defineServer } from '#servers/define'

interface Request {
  path: string
  method?: string
  headers?: Record<string, string>
  json?: unknown
}

const path = { type: 'string', description: 'Path on the API, for example /api/orders/12.' }
const headers = { type: 'object', additionalProperties: { type: 'string' } }

export function httpServer(url: string) {
  const send = async ({ path, method = 'GET', headers = {}, json }: Request) => {
    const target = new URL(path, url)
    if (target.origin !== new URL(url).origin) {
      throw new Error(`${path} is outside ${url}`)
    }
    const response = await fetch(target, {
      method,
      headers: json === undefined ? headers : { 'content-type': 'application/json', ...headers },
      body: json === undefined ? undefined : JSON.stringify(json),
      signal: AbortSignal.timeout(10_000),
    })
    const text = await response.text()
    let body: unknown = text
    try {
      body = JSON.parse(text)
    } catch {
      // Not JSON: keep the text.
    }
    return { status: response.status, headers: Object.fromEntries(response.headers), body }
  }

  return defineServer('dejavu-http', [
    {
      name: 'get',
      description: 'GET a path. Returns { status, headers, body }; body is parsed when it is JSON.',
      input: { properties: { path, headers }, required: ['path'] },
      readOnly: true,
      run: ({ path, headers }: Request) => send({ path, headers }),
    },
    {
      name: 'request',
      description: 'Send any HTTP request, with an optional JSON body. For setup and teardown only.',
      input: {
        properties: { method: { enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }, path, headers, json: {} },
        required: ['method', 'path'],
      },
      readOnly: false,
      run: send,
    },
  ])
}
