import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { CONFIG_FILE, resolveConfig, type Config } from './config.js'
import { setTimeout as sleep } from 'node:timers/promises'
import { stringify } from 'yaml'
import { Browser } from './browser.js'
import { listResponses } from './response.js'
import { createScope, formatFailure, runBackendCheck } from './execute.js'
import { appGuide, guide, instructions } from './guide.js'
import { maskTools, secretsFor } from './mask.js'
import { interpolate, type Scope } from './interpolate.js'
import { assertValid, parseJourney } from './load.js'
import { definitions } from './schema.js'
import { defineServer, type ToolDefinition } from './servers/define.js'
import { Connectors } from './connectors.js'
import { assertStable } from './stable.js'
import { isPageConnector, type Action, type Capture, type Journey, type Scalar, type Connector, type BackendCheck, type Step, type UiCheck } from './types.js'

interface Session {
  browser: Browser
  /** The app under test, from the journey or the config. */
  baseUrl: string
  journey: Journey
  scope: Scope
  connectors: Connectors
}

interface StepInput {
  step: string
  description?: string
}

/**
 * Finds run-specific values typed as literals, which would make the journey pass only once.
 * Short values such as "1" are often a coincidence, so those are only worth a warning.
 */
export function findLiterals(value: unknown, scope: Scope): { certain: string[]; possible: string[] } {
  const strings: string[] = []
  const collect = (item: unknown): void => {
    if (typeof item === 'string' || typeof item === 'number') strings.push(String(item))
    else if (item && typeof item === 'object') Object.values(item).forEach(collect)
  }
  collect(value)
  const certain: string[] = []
  const possible: string[] = []
  const known = [
    ...Object.entries(scope.captured).map(([name, item]) => [`\${captured.${name}}`, String(item)] as const),
    ...Object.entries(scope.vars).map(([name, item]) => [`\${vars.${name}}`, String(item)] as const),
    ['${run.id}', scope.run.id] as const,
  ]
  for (const [variable, text] of known) {
    if (text.length >= 4 && strings.some((item) => item.includes(text))) certain.push(`"${text}" is ${variable}`)
    else if (text.length < 4 && strings.includes(text)) possible.push(`"${text}" is also the value of ${variable}`)
  }
  return { certain, possible }
}

export function authoringServer({ headless = false, config = resolveConfig(undefined) }: { headless?: boolean; config?: Config } = {}) {
  let session: Session | null = null

  const current = (): Session => {
    if (!session) throw new Error('Call start_journey first')
    return session
  }
  const close = async () => {
    const old = session
    session = null
    await old?.connectors.close()
  }

  const look = async (browser: Browser): Promise<string> => {
    await sleep(500) // Lets the page finish what an action started.
    return browser.look()
  }

  /** Returns the step to add to: the last one, or a new one when the name is new. Nothing is saved yet. */
  const draftStep = ({ step: name, description }: StepInput) => {
    const { steps } = current().journey
    const last = steps.at(-1)
    if (last?.name !== name && steps.some((step) => step.name === name))
      throw new Error(`Step "${name}" is already finished. Add to the last step or start a new one`)
    const step: Step = last?.name === name ? structuredClone(last) : { name }
    if (description) step.description = description
    const save = () => {
      if (last?.name === name) steps.pop()
      // A fixed key order keeps the YAML readable, whatever order the parts were added in.
      steps.push({
        name,
        ...(step.description && { description: step.description }),
        ...(step.do && { do: step.do }),
        ...(step.expect && { expect: step.expect }),
        ...(step.capture && { capture: step.capture }),
      })
    }
    return { step, save }
  }

  const refuseLiterals = (value: unknown): string => {
    const { certain, possible } = findLiterals(value, current().scope)
    if (certain.length)
      throw new Error(`Not recorded. This value changes on every run, so use the variable: ${certain.join('; ')}`)
    return possible.length ? `\nCheck this: ${possible.join('; ')}. Use the variable if that is what you mean.` : ''
  }

  const stepInput = {
    step: { type: 'string', description: 'Step name. A new name starts a new step; the last name adds to it.' },
    description: {
      type: 'string',
      description: "What the step proves, in the person's own words, and anything that would help explain a failure later.",
    },
  }
  const input = (properties: Record<string, unknown>, required: string[]) => ({ properties, required, definitions })
  const part = (name: string) => ({ $ref: `#/definitions/${name}` })

  const tools: ToolDefinition[] = [
    {
      name: 'get_started',
      description: 'Read this first. Explains how to record a journey, step by step, with the person.',
      readOnly: true,
      input: input({}, []),
      run: async () => [guide(), appGuide(config)].filter(Boolean).join('\n\n'),
    },
    {
      name: 'start_journey',
      description:
        "Open a browser through Microsoft's Playwright MCP, as the journey's page connector, and start a new draft journey. Replaces a draft that was not saved.",
      readOnly: false,
      input: input(
        {
          name: { type: 'string' },
          baseUrl: {
            type: 'string',
            description: `Only when the app is not the one in ${CONFIG_FILE}, for example \${env.APP_URL}.`,
          },
          description: { type: 'string', description: 'What the journey proves, in the person\'s own words.' },
          vars: {
            type: 'object',
            description: 'Values made fresh for each run, for example { "email": "guest+${run.id}@test.local" }.',
          },
        },
        ['name'],
      ),
      run: async (args: { name: string; baseUrl?: string; description?: string; vars?: Record<string, Scalar> }) => {
        const { name, description, vars } = args
        const own = args.baseUrl !== undefined && args.baseUrl !== config.baseUrl ? args.baseUrl : undefined
        const baseUrl = own ?? config.baseUrl
        if (baseUrl === undefined) throw new Error(`Give baseUrl, or set it in ${CONFIG_FILE}`)
        const scope = createScope({ vars })
        interpolate(baseUrl, scope)
        await close()
        const connectors = new Connectors({ headed: !headless })
        // The config's connectors are shared by every journey, so the journey file does not repeat them.
        for (const [name, connector] of Object.entries(config.connectors)) await connectors.add(name, interpolate(connector, scope))
        const page = Object.entries(config.connectors).find(([, connector]) => isPageConnector(connector))?.[0]
        const added: Record<string, Connector> = {}
        if (!page) {
          added.browser = { builtin: 'playwright' }
          await connectors.add('browser', added.browser)
        }
        const journey: Journey = {
          name,
          ...(description && { description }),
          ...(own !== undefined && { baseUrl: own }),
          ...(!page && { connectors: added }),
          ...(vars && { vars }),
          steps: [],
        }
        const browser = new Browser(connectors, page ?? 'browser')
        // The pointer, as in --watch, so that whoever records sees each click. Only in the visible browser that Dejavu starts itself.
        const pageConnector = page ? config.connectors[page] : undefined
        const builtin = !pageConnector || ('builtin' in pageConnector && pageConnector.builtin === 'playwright')
        if (builtin && !headless) browser.showActions(500)
        session = { browser, baseUrl, journey, scope, connectors }
        return {
          started: name,
          app: interpolate(baseUrl, scope),
          connectors: connectors.list().map(({ name }) => name),
          vars: scope.vars,
          ...(config.envKeys.length && { testData: config.envKeys.map((key) => `\${env.${key}}`) }),
        }
      },
    },
    {
      name: 'look_at_page',
      description: 'Show the current URL, test IDs and accessibility tree, to choose a locator from.',
      readOnly: true,
      input: input({}, []),
      run: () => look(current().browser),
    },
    {
      name: 'do_ui_step',
      description:
        "Perform one action in Dejavu's own browser and, if it works, record it. Returns the requests the page made in this step and the page afterwards.",
      readOnly: false,
      input: input({ ...stepInput, action: part('action') }, ['step', 'action']),
      run: async ({ action, ...about }: StepInput & { action: Action }) => {
        assertValid('action', action)
        assertStable(action)
        const { browser, journey, scope } = current()
        const { step, save } = draftStep(about)
        if (step.expect || step.capture)
          throw new Error('This step already has checks, and those run after its actions. Start a new step')
        const hint = refuseLiterals(action)
        // Like the replay, keep the responses from the step's first action on, for `response` checks.
        if (!step.do?.length) await browser.listen()
        await browser.act(interpolate(action, scope), interpolate(current().baseUrl, scope))
        ;(step.do ??= []).push(action)
        save()
        await sleep(500)
        const requests = listResponses((await browser.responses()) ?? [])
        const sent = requests.length
          ? `\nRequests the page made in this step, which a \`response\` check can check:\n${requests.join('\n')}`
          : ''
        return `Recorded.${hint}${sent}\n${await look(browser)}`
      },
    },
    {
      name: 'add_ui_check',
      description: 'Check the page now and, if the check passes, record it.',
      readOnly: false,
      input: input({ ...stepInput, check: part('uiCheck') }, ['step', 'check']),
      run: async ({ check, ...about }: StepInput & { check: UiCheck }) => {
        assertValid('uiCheck', check)
        assertStable(check)
        const { browser, scope } = current()
        const { step, save } = draftStep(about)
        const hint = refuseLiterals(check)
        const { mismatches, ...found } = await browser.check(interpolate(check, scope))
        if (mismatches.length)
          throw new Error(`Not recorded. ${formatFailure({ message: 'The check fails now', mismatches, ...('response' in found && { response: found.response }) })}`)
        ;((step.expect ??= {}).ui ??= []).push(check)
        save()
        return `Recorded. The check passes.${hint}`
      },
    },
    {
      name: 'capture_value',
      description: 'Read a value that changes per run from the page, and record it as ${captured.name}.',
      readOnly: false,
      input: input({ ...stepInput, name: { type: 'string' }, capture: part('capture') }, ['step', 'name', 'capture']),
      run: async ({ name, capture, ...about }: StepInput & { name: string; capture: Capture }) => {
        assertValid('capture', capture)
        assertStable(capture)
        const { browser, scope } = current()
        const { step, save } = draftStep(about)
        if (step.expect?.backend) throw new Error('This step already has backend checks, and those run last. Start a new step')
        const value = await browser.capture(interpolate(capture, scope))
        ;(step.capture ??= {})[name] = capture
        save()
        scope.captured[name] = value
        return { recorded: `\${captured.${name}}`, value }
      },
    },
    {
      name: 'list_connectors',
      description: 'List the connected MCP servers and their tools.',
      readOnly: true,
      input: input({}, []),
      run: async () => ({
        connectors: current()
          .connectors.list()
          .map(({ name, tools }) => ({
            name,
            tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
          })),
      }),
    },
    {
      name: 'add_connector',
      description: 'Connect to an MCP server that backend checks can call, and record it. Use ${env.X} for secrets.',
      readOnly: false,
      input: input({ name: { type: 'string' }, connector: part('connector') }, ['name', 'connector']),
      run: async ({ name, connector }: { name: string; connector: Connector }) => {
        assertValid('connector', connector)
        const { journey, scope, connectors } = current()
        if (isPageConnector(connector)) throw new Error('The journey already has its page connector')
        if (connectors.list().some((known) => known.name === name)) throw new Error(`"${name}" is already connected`)
        const tools = await connectors.add(name, interpolate(connector, scope))
        ;(journey.connectors ??= {})[name] = connector
        return { connected: name, tools: tools.map(({ name, description }) => ({ name, description })) }
      },
    },
    {
      name: 'run_check_now',
      description: 'Call a read-only tool on a connector and return the real result. Records nothing.',
      readOnly: true,
      input: input({ call: part('toolCall') }, ['call']),
      run: async ({ call }) => {
        assertValid('toolCall', call)
        const { scope, connectors } = current()
        connectors.assertUsable(call, 'check')
        return { result: await connectors.call(interpolate(call, scope)) }
      },
    },
    {
      name: 'add_backend_check',
      description: 'Run a backend check now and, if it passes, record it.',
      readOnly: false,
      input: input({ ...stepInput, check: part('backendCheck') }, ['step', 'check']),
      run: async ({ check, ...about }: StepInput & { check: BackendCheck }) => {
        assertValid('backendCheck', check)
        const { step, save } = draftStep(about)
        const hint = refuseLiterals({ args: check.args, expect: check.expect })
        const { result, failure } = await runBackendCheck(current(), check)
        if (failure) throw new Error(`Not recorded. ${formatFailure(failure)}`)
        ;((step.expect ??= {}).backend ??= []).push(check)
        save()
        return `Recorded. The check passes.${hint}\n${JSON.stringify(result, null, 2)}`
      },
    },
    {
      name: 'undo_last_step',
      description: 'Remove the last step, with its checks, from the draft. The browser stays where it is.',
      readOnly: false,
      input: input({}, []),
      run: async () => {
        const { journey, scope } = current()
        const step = journey.steps.pop()
        if (!step) throw new Error('There is no step to undo')
        const captures = [step.capture, ...(step.expect?.backend ?? []).map(({ capture }) => capture)]
        for (const name of captures.flatMap((capture) => Object.keys(capture ?? {}))) delete scope.captured[name]
        const url = await current().browser.run('async (page) => page.url()')
        return { removed: step.name, steps: journey.steps.map(({ name }) => name), url }
      },
    },
    {
      name: 'save_journey',
      description: 'Validate the draft and write it to a *.journey.yaml file in the project.',
      readOnly: false,
      input: input(
        {
          path: {
            type: 'string',
            description: `File name that ends in .journey.yaml. It goes in the journeys folder from ${CONFIG_FILE}.`,
          },
          overwrite: { type: 'boolean', default: false },
        },
        ['path'],
      ),
      run: async ({ path, overwrite = false }: { path: string; overwrite?: boolean }) => {
        const file = resolve(config.journeys, path)
        const project = relative(config.root, file)
        if (project.startsWith('..') || isAbsolute(project)) throw new Error('The path must be inside the project')
        const inside = relative(process.cwd(), file)
        if (!file.endsWith('.journey.yaml')) throw new Error('The file name must end in .journey.yaml')
        if (existsSync(file) && !overwrite) throw new Error(`${inside} already exists. Set overwrite to replace it`)
        const { steps, ...head } = current().journey
        const yaml = stringify({ ...head, steps }, { lineWidth: 110 })
        parseJourney(yaml, inside, config)
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, yaml)
        const name = relative(config.journeys, file).replace(/\.journey\.yaml$/, '')
        return `Saved ${inside}. Replay it with: npx dejavu run ${name}\n\n${yaml}`
      },
    },
  ]

  // Whatever goes back to the agent, page snapshots and errors too, has the secrets masked.
  return defineServer('dejavu', maskTools(tools, () => secretsFor(session?.journey, config.envKeys)), { instructions, close })
}
