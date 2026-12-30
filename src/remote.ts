import { spawn } from 'node:child_process'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer, type Server as HttpServer, type IncomingMessage } from 'node:http'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { parse } from 'yaml'
import { CONFIG_FILE, ENV_FILE } from './config.js'
import { Connectors } from './connectors.js'
import { createScope } from './execute.js'
import { appGuide, guide, instructions } from './guide.js'
import { interpolate, references } from './interpolate.js'
import { parseJourney } from './load.js'
import { maskTools, secretsFor } from './mask.js'
import { definitions } from './schema.js'
import { defineServer } from './servers/define.js'
import { assertStable } from './stable.js'
import type { Config } from './types/config.js'
import { isPageConnector } from './types/connector.js'
import type { Journey } from './types/journey.js'
import type { Step } from './types/step.js'
import type { ToolCall } from './types/tool-call.js'
import type { ToolDefinition } from './types/tool-definition.js'

const MAX_BODY = 1024 * 1024
const REPLAY_TIMEOUT = 180_000
const FILE_NAME = /^[a-z0-9][a-z0-9-]*\.journey\.yaml$/

/**
 * Rules for a journey that arrives over the internet, as written, before the config fills it in. Replaying one starts
 * the programs in `connectors`, opens pages and reports what it finds, so it may only use what the app's config chose.
 */
export function assertAllowed(journey: Journey, envKeys: string[] = []): void {
  if (journey.connectors) {
    throw new Error(`Leave connectors out: they come from ${CONFIG_FILE}`)
  }
  if (journey.baseUrl !== undefined) {
    throw new Error(`Leave baseUrl out: it comes from ${CONFIG_FILE}`)
  }
  if (journey.setup || journey.teardown) {
    throw new Error('setup and teardown are not allowed here. Add them by hand')
  }
  // A direct call to the page connector could run any code in its browser, so only the short forms are allowed.
  for (const step of journey.steps) {
    const direct = [
      ...(step.do ?? []).map(({ mcp }) => mcp),
      ...(step.expect?.ui ?? []).map(({ mcp }) => mcp),
      ...Object.values(step.capture ?? {}).map(({ call }) => call),
    ]
    if (direct.some(Boolean)) {
      throw new Error('mcp actions, checks and captures are not allowed here. Add them by hand')
    }
  }

  // Only the app's test data, never the rest of this computer's environment.
  const env = references(journey).find(({ space, key }) => space === 'env' && !envKeys.includes(key))
  if (env) {
    throw new Error(`\${env.${env.key}} is not allowed here. Only the names in ${ENV_FILE} are`)
  }
  const paths = journey.steps.flatMap((step: Step) => (step.do ?? []).flatMap(({ goto }) => goto ?? []))
  // A literal leading slash, and not "//host" or "/\host", keeps the browser on the app under test.
  const outside = paths.find((path) => !/^\/(?![/\\\t\r\n$])/.test(path))
  if (outside !== undefined) {
    throw new Error(`goto must be a path on the app, such as /catalog, not ${outside}`)
  }
}

function replay(file: string, root: string): Promise<{ passed: boolean; report: string }> {
  const cli = fileURLToPath(new URL('../bin/dejavu.js', import.meta.url))
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, 'run', file], {
      cwd: root,
      env: { ...process.env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: REPLAY_TIMEOUT,
    })
    let report = ''
    const collect = (chunk: Buffer) => (report = (report + chunk).slice(-20_000))
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    child.on('error', (error) => resolve({ passed: false, report: error.message }))
    child.on('close', (code, signal) =>
      resolve({ passed: code === 0, report: signal ? `${report}\nStopped after ${REPLAY_TIMEOUT / 1000}s` : report }),
    )
  })
}

/** Tools for a Claude that clicks in its own browser and only needs the system behind the page. */
export function remoteTools(config: Config, connectors: Connectors): ToolDefinition[] {
  const scope = createScope({})
  const folder = config.journeys
  const saved = () =>
    readdirSync(folder)
      .filter((name) => FILE_NAME.test(name))
      .sort()
  // A journey that the app already has shows its style best. A new app gets the skill's example.
  const example = () => {
    const [first] = saved()
    if (first) {
      return readFileSync(join(folder, first), 'utf8')
    }
    return readFileSync(new URL('../skills/record-journey/references/step-example.md', import.meta.url), 'utf8')
  }
  let replaying: Promise<unknown> = Promise.resolve()
  return maskTools(tools(), () => secretsFor(undefined, config.envKeys))

  function tools(): ToolDefinition[] {
    return [
      {
        name: 'get_started',
        description:
          'Read this first. Explains how to record a journey, and shows the app, the connectors and an example.',
        readOnly: true,
        input: { properties: {} },
        run: async () =>
          [
            guide(),
            `App under test: ${interpolate(config.baseUrl, scope)}`,
            `Connectors and baseUrl come from ${CONFIG_FILE}, so a journey leaves them out.`,
            appGuide(config),
            `Saved journeys: ${saved().join(', ') || 'none'}`,
            'Connectors and their tools:',
            JSON.stringify(
              connectors.list().map(({ name, tools }) => ({
                name,
                tools: tools
                  .filter(({ annotations }) => annotations?.readOnlyHint !== false)
                  .map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
              })),
              null,
              2,
            ),
            'Example:',
            example(),
          ].join('\n\n'),
      },
      {
        name: 'run_check',
        description: 'Look at the system behind the page now, for example the database. Returns the real result.',
        readOnly: true,
        input: { properties: { call: { $ref: '#/definitions/toolCall' } }, required: ['call'], definitions },
        run: async ({ call }: { call: ToolCall }) => {
          const { connector, tool, args } = call
          if (references(args).length) {
            throw new Error('Use real values here, not ${...} variables')
          }
          connectors.assertUsable({ connector, tool }, 'check')
          return { result: await connectors.call({ connector, tool, args }) }
        },
      },
      {
        name: 'save_journey',
        description:
          'Validate a journey, save it, and replay it at once in a clean browser. Returns the replay report.',
        readOnly: false,
        input: {
          properties: {
            file: { type: 'string', description: 'File name such as remove-from-cart.journey.yaml.' },
            yaml: { type: 'string', description: 'The whole journey file.' },
            overwrite: { type: 'boolean', default: false },
          },
          required: ['file', 'yaml'],
        },
        run: async ({ file, yaml, overwrite = false }: { file: string; yaml: string; overwrite?: boolean }) => {
          if (!FILE_NAME.test(file)) {
            throw new Error('The name must look like remove-from-cart.journey.yaml')
          }
          // The journey as written may not choose connectors or the app. The config fills those in.
          const journey = parseJourney(yaml, file, config)
          assertAllowed(parse(yaml) as Journey, config.envKeys)
          assertStable(journey.steps)
          const path = join(folder, file)
          if (existsSync(path) && !overwrite) {
            throw new Error(`${file} already exists. Set overwrite to replace it`)
          }
          // "wx" also refuses a link that points to nothing; a link to a real file is caught here.
          if (existsSync(path) && realpathSync(path) !== path) {
            throw new Error(`${file} is a link`)
          }
          writeFileSync(path, yaml, { flag: overwrite && existsSync(path) ? 'w' : 'wx' })
          // One at a time, because every replay writes the same report folder.
          const run = replaying.then(() => replay(path, config.root))
          replaying = run
          const { passed, report } = await run
          return { saved: relative(process.cwd(), path), replay: passed ? 'passed' : 'failed', report }
        },
      },
    ]
  }
}

/** Reads the token, or makes one the first time, so the connector keeps working after a restart. */
export function loadToken(file: string): string {
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, randomBytes(32).toString('base64url'), { mode: 0o600, flag: 'wx' })
  }
  chmodSync(file, 0o600)
  const token = readFileSync(file, 'utf8').trim()
  if (token.length < 32) {
    throw new Error(`The token in ${file} is too short. Delete the file to get a new one`)
  }
  return token
}

const digest = (text: string) => createHash('sha256').update(text).digest()

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_BODY) {
      throw new Error('Too large')
    }
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export interface RemoteOptions {
  /** The app's config. Its baseUrl and connectors are the only ones that may be used, and journeys are saved in its folder. */
  config: Config
  token: string
  port: number
}

/** Serves the tools as a stateless Streamable HTTP server on this computer only. A tunnel makes it public. */
export async function startRemoteServer({ config, token, port }: RemoteOptions) {
  mkdirSync(config.journeys, { recursive: true })
  const settings = { ...config, journeys: realpathSync(config.journeys) }
  const connectors = new Connectors()
  const scope = createScope({})
  // The page connector only runs in replays. Claude looks at the page in its own browser.
  for (const [name, connector] of Object.entries(config.connectors)) {
    if (!isPageConnector(connector)) {
      await connectors.add(name, interpolate(connector, scope))
    }
  }

  const tools = remoteTools(settings, connectors)
  const expected = digest(token)

  const http: HttpServer = createServer(async (request, response) => {
    const answer = (status: number, message: string) => {
      if (response.headersSent) {
        return
      }
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: message }))
    }
    try {
      if (request.url?.split('?')[0] !== '/mcp') {
        return answer(404, 'Not found')
      }
      const given = (request.headers.authorization ?? '').replace(/^Bearer /i, '')
      if (!timingSafeEqual(digest(given), expected)) {
        return answer(401, 'Unauthorized')
      }
      if (request.method !== 'POST') {
        return answer(405, 'Method not allowed')
      }
      const body = await readBody(request).catch(() => undefined)
      if (body === undefined) {
        return answer(400, 'Send one JSON body of at most 1 MB')
      }

      const server = defineServer('dejavu', tools, {
        instructions,
      })
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
      response.on('close', () => void server.close())
      await server.connect(transport as Parameters<typeof server.connect>[0])
      await transport.handleRequest(request, response, body)
    } catch (error) {
      console.error(error)
      answer(500, 'Internal error')
    }
  })
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject)
    http.listen(port, '127.0.0.1', resolve)
  })
  const close = async () => {
    http.closeAllConnections()
    await new Promise((resolve) => http.close(resolve))
    await connectors.close()
  }
  return { http, close }
}
