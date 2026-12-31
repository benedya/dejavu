import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import type { CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js'
import { chromium } from '@playwright/test'
import { builtins } from '#servers/index'
import type { Connector } from '#types/connector'
import { isPageConnector } from '#types/connector'
import type { Journey } from '#types/journey'
import type { Step } from '#types/step'
import type { ToolCall } from '#types/tool-call'
import { VERSION } from '#version'

export const CALL_TIMEOUT = 15_000
const CONNECT_TIMEOUT = 60_000 // npx may have to download a server first.

export interface ConnectorOptions {
  /** Show the browser of the page connector, instead of running it headless. */
  headed?: boolean
  /** Where the page connector writes traces, screenshots and console logs. */
  outputDir?: string
}

/** Where the page connector puts its window when it is shown: next to the progress panel. */
export const PANEL_WIDTH = 520

const PLAYWRIGHT_MCP = join(dirname(createRequire(import.meta.url).resolve('@playwright/mcp/package.json')), 'cli.js')

/**
 * Microsoft's Playwright MCP server, set up for tests: a fresh profile for every run, and no page snapshot or settle time
 * after each action, because checks wait for what they expect anyway. It uses the Chromium that Playwright installed.
 */
function playwrightArgs({
  headed = false,
  outputDir = mkdtempSync(join(tmpdir(), 'dejavu-')),
}: ConnectorOptions): string[] {
  mkdirSync(outputDir, { recursive: true })
  const args = [
    PLAYWRIGHT_MCP,
    '--isolated',
    '--caps=devtools',
    '--snapshot-mode=none',
    '--timeout-settle=0',
    '--timeout-action=10000',
    '--timeout-navigation=30000',
    '--viewport-size=1280x720',
    `--executable-path=${chromium.executablePath()}`,
    `--output-dir=${outputDir}`,
  ]
  if (!headed) {
    return [...args, '--headless']
  }
  const config = join(outputDir, 'playwright-mcp.json')
  const position = [`--window-position=${PANEL_WIDTH + 10},0`]
  writeFileSync(config, JSON.stringify({ browser: { launchOptions: { args: position } } }))
  return [...args, `--config=${config}`]
}

async function transportFor(connector: Connector, options: ConnectorOptions): Promise<Transport> {
  if ('builtin' in connector && connector.builtin === 'playwright') {
    return new StdioClientTransport({
      command: process.execPath,
      args: playwrightArgs(options),
      env: getDefaultEnvironment(),
      stderr: 'pipe',
    })
  }
  if ('builtin' in connector) {
    const [client, server] = InMemoryTransport.createLinkedPair()
    await builtins[connector.builtin](connector.url).connect(server)
    return client
  }
  if ('url' in connector.mcp) {
    return new StreamableHTTPClientTransport(new URL(connector.mcp.url), {
      requestInit: { headers: connector.mcp.headers },
    }) as Transport
  }
  const { command, args, env, cwd } = connector.mcp
  return new StdioClientTransport({
    command,
    args,
    cwd,
    env: { ...getDefaultEnvironment(), ...env },
    stderr: 'pipe',
  })
}

/** What a check sees: structured content if the server sends it, else the text, parsed when it is JSON. */
export function readResult(result: CallToolResult): unknown {
  if (result.structuredContent) {
    return result.structuredContent
  }
  const text = result.content.map((item) => (item.type === 'text' ? item.text : '')).join('')
  try {
    return JSON.parse(text)
  } catch {
    return { text }
  }
}

/** The MCP servers of one journey run. A plain client: it calls the tools it is told to, nothing else. */
export class Connectors {
  private connected = new Map<string, { client: Client; tools: Tool[]; page: boolean }>()

  constructor(private readonly options: ConnectorOptions = {}) {}

  async add(name: string, connector: Connector): Promise<Tool[]> {
    const client = new Client({ name: 'dejavu', version: VERSION })
    const transport = await transportFor(connector, this.options)
    let stderr = ''
    if (transport instanceof StdioClientTransport) {
      transport.stderr?.on('data', (chunk) => (stderr = (stderr + chunk).slice(-2000)))
    }
    try {
      await client.connect(transport, { timeout: CONNECT_TIMEOUT })
      const tools: Tool[] = []
      let cursor: string | undefined
      do {
        const page = await client.listTools({ cursor }, { timeout: CALL_TIMEOUT })
        tools.push(...page.tools)
        cursor = page.nextCursor
      } while (cursor)
      await this.connected.get(name)?.client.close()
      this.connected.set(name, { client, tools, page: isPageConnector(connector) })
      return tools
    } catch (error) {
      await client.close().catch(() => {})
      const details = stderr.trim() ? `\n${stderr.trim()}` : ''
      throw new Error(`Connector "${name}" did not start: ${(error as Error).message}${details}`)
    }
  }

  list(): { name: string; tools: Tool[]; page: boolean }[] {
    return [...this.connected].map(([name, { tools, page }]) => ({ name, tools, page }))
  }

  /** The name of the connector that drives the browser, if one is connected. */
  get page(): string | undefined {
    return [...this.connected].find(([, { page }]) => page)?.[0]
  }

  /** Fails when a tool does not exist, or when a check would use a tool that changes data. */
  assertUsable({ connector, tool }: ToolCall, purpose: 'check' | 'call' | 'page'): void {
    const { tools, page } = this.get(connector)
    if (purpose === 'page' && !page) {
      throw new Error(`"${connector}" does not drive the page, so \`do\`, page checks and captures cannot use it`)
    }
    const found = tools.find((candidate) => candidate.name === tool)
    if (!found) {
      throw new Error(
        `Connector "${connector}" has no tool "${tool}". It has: ${tools.map(({ name }) => name).join(', ')}`,
      )
    }
    if (purpose === 'check' && found.annotations?.readOnlyHint === false) {
      throw new Error(`"${connector}.${tool}" can change data, so a check cannot use it. Use it in setup or teardown`)
    }
  }

  async call({ connector, tool, args }: ToolCall): Promise<unknown> {
    const { client } = this.get(connector)
    const result = (await client.callTool({ name: tool, arguments: args }, undefined, {
      timeout: CALL_TIMEOUT,
    })) as CallToolResult
    if (!result.isError) {
      return readResult(result)
    }
    const text = result.content.map((item) => (item.type === 'text' ? item.text : '')).join('\n')
    throw new Error(text || `${connector}.${tool} failed without a message`)
  }

  async close(): Promise<void> {
    await Promise.allSettled([...this.connected.values()].map(({ client }) => client.close()))
    this.connected.clear()
  }

  private get(name: string) {
    const connector = this.connected.get(name)
    if (!connector) {
      throw new Error(`There is no connector named "${name}"`)
    }
    return connector
  }
}

/** A step's direct calls to the page connector: its `mcp` actions and checks, and its `mcp` captures. */
export const pageCalls = (step: Step): ToolCall[] =>
  [
    ...(step.do ?? []).map(({ mcp }) => mcp),
    ...(step.expect?.ui ?? []).map(({ mcp }) => mcp),
    ...Object.values(step.capture ?? {}).map(({ call }) => call),
  ].filter((call) => call !== undefined)

/** Finds a misspelled tool before the browser does anything. */
export function assertTools(journey: Journey, connectors: Connectors): void {
  for (const step of [...(journey.setup ?? []), ...journey.steps, ...(journey.teardown ?? [])]) {
    for (const call of step.call ?? []) {
      connectors.assertUsable(call, 'call')
    }
    for (const check of step.expect?.backend ?? []) {
      connectors.assertUsable(check, 'check')
    }
    for (const call of pageCalls(step)) {
      connectors.assertUsable(call, 'page')
    }
  }
}
