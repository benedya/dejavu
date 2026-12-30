import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { Document, isNode, isScalar, isSeq, type Node, parseDocument, visit } from 'yaml'
import { Browser } from './browser.js'
import { CONFIG_FILE, resolveConfig } from './config.js'
import { Connectors } from './connectors.js'
import { createScope, formatFailure, runBackendCheck, runStep } from './execute.js'
import { appGuide, guide, instructions } from './guide.js'
import { interpolate } from './interpolate.js'
import { assertValid, parseJourney } from './load.js'
import { maskTools, secretsFor } from './mask.js'
import { listResponses } from './response.js'
import { definitions } from './schema.js'
import { defineServer } from './servers/define.js'
import { assertStable } from './stable.js'
import type { Action } from './types/action.js'
import type { BackendCheck } from './types/backend-check.js'
import type { Capture } from './types/capture.js'
import type { Config } from './types/config.js'
import type { Connector } from './types/connector.js'
import { isPageConnector } from './types/connector.js'
import type { Journey } from './types/journey.js'
import type { Scalar } from './types/scalar.js'
import type { Scope } from './types/scope.js'
import type { Step } from './types/step.js'
import type { ToolDefinition } from './types/tool-definition.js'
import type { UiCheck } from './types/ui-check.js'

interface Session {
  browser: Browser
  /** The app under test, from the journey or the config. */
  baseUrl: string
  journey: Journey
  scope: Scope
  connectors: Connectors
  /** Set when a saved journey is open for editing. */
  edit?: Edit
}

/**
 * A saved journey that is open for editing. The draft's steps are the ones before the place being edited, and the
 * browser is where they leave it, so the recording tools work as for a new journey. `rest` are the steps after it.
 */
interface Edit {
  file: string
  /** The file as it was opened. Steps that are not changed keep their text, comments included. */
  text: string
  /** The steps as they were opened: a step that is still one of these objects was not changed. */
  original: Step[]
  rest: Step[]
}

/** YAML as a person would write it: a map of plain values on one line, such as a locator { role: button, name: Save }. */
export function toYaml(value: unknown): string {
  const document = new Document(value)
  visit(document, {
    Map(_, map, path) {
      // A list item stays a block, as in - goto: /cart
      if (isSeq(path.at(-1))) {
        return
      }
      const plain = map.items.every((pair) => isScalar(pair.value) && !String(pair.value.value).includes('\n'))
      const length = map.items.reduce(
        (sum, pair) =>
          sum +
          String(isScalar(pair.key) ? pair.key.value : pair.key).length +
          String(isScalar(pair.value) ? pair.value.value : '').length +
          4,
        4,
      )
      if (map.items.length && plain && length <= 80) {
        map.flow = true
      }
    },
  })
  return document.toString({ lineWidth: 110 })
}

/**
 * Writes an edited journey back to its file. A step that was not changed keeps its text exactly, comments included,
 * so only the steps that changed differ from the file as it was.
 */
export function editedText(text: string, original: Step[], steps: Step[]): string {
  const sequence = parseDocument(text).get('steps', true)
  if (
    !isSeq(sequence) ||
    sequence.flow ||
    !sequence.items.length ||
    sequence.items.some((item) => !isNode(item) || !item.range)
  ) {
    return toYaml({ ...(parseDocument(text).toJS() as Journey), steps })
  }
  const lineStart = (offset: number) => text.lastIndexOf('\n', offset - 1) + 1
  const lineEnd = (offset: number) => {
    const end = text.indexOf('\n', offset)
    return end < 0 ? text.length : end + 1
  }
  const items = sequence.items as Node[]
  const starts = items.map((item) => lineStart(item.range![0]))
  const end = lineEnd(items.at(-1)!.range![2] - 1)
  // Each step's text runs to the next one. Comment lines just above a step belong to that step.
  const parts = items.map((_, index) => text.slice(starts[index], starts[index + 1] ?? end))
  for (let index = 0; index + 1 < parts.length; index++) {
    const lines = parts[index]!.split(/(?<=\n)/)
    let cut = lines.length
    while (cut > 0 && /^\s*#/.test(lines[cut - 1]!)) {
      cut--
    }
    parts[index + 1] = lines.slice(cut).join('') + parts[index + 1]
    parts[index] = lines.slice(0, cut).join('')
  }
  const indent = ' '.repeat(
    starts[0]! === items[0]!.range![0] ? 0 : text.slice(starts[0], items[0]!.range![0]).search(/-/),
  )
  const blank = /\n\s*\n$/.test(parts[0]!) ? '\n' : ''
  const written = steps.map((step) => {
    const index = original.indexOf(step)
    if (index >= 0) {
      return parts[index]!.endsWith('\n') ? parts[index]! : `${parts[index]}\n`
    }
    const yaml = toYaml([step])
    return yaml.replace(/^(?=.)/gm, indent) + blank
  })
  let body = written.join('')
  // The last step has no blank line after it, as before.
  if (!/\n\s*\n$/.test(text.slice(starts.at(-1), end))) {
    body = body.replace(/\n\s*\n$/, '\n')
  }
  return text.slice(0, starts[0]) + body + text.slice(end)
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
    if (typeof item === 'string' || typeof item === 'number') {
      strings.push(String(item))
    } else if (item && typeof item === 'object') {
      Object.values(item).forEach(collect)
    }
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
    if (text.length >= 4 && strings.some((item) => item.includes(text))) {
      certain.push(`"${text}" is ${variable}`)
    } else if (text.length < 4 && strings.includes(text)) {
      possible.push(`"${text}" is also the value of ${variable}`)
    }
  }
  return { certain, possible }
}

export function authoringServer({
  headless = false,
  config = resolveConfig(undefined),
}: {
  headless?: boolean
  config?: Config
} = {}) {
  let session: Session | null = null

  const current = (): Session => {
    if (!session) {
      throw new Error('Call start_journey first')
    }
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
    if (last?.name !== name && steps.some((step) => step.name === name)) {
      throw new Error(`Step "${name}" is already finished. Add to the last step or start a new one`)
    }
    if (last?.name !== name && current().edit?.rest.some((step) => step.name === name)) {
      throw new Error(`Step "${name}" comes later in the journey. Give the new step another name`)
    }
    const step: Step = last?.name === name ? structuredClone(last) : { name }
    if (description) {
      step.description = description
    }
    const save = () => {
      if (last?.name === name) {
        steps.pop()
      }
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

  /**
   * Opens the browser and the connectors for a draft, and makes it the session. The page connector is the config's,
   * or else a built-in Playwright one that the journey names itself, so that it replays as it was recorded.
   */
  const begin = async (journey: Journey, edit?: Edit): Promise<Session> => {
    const baseUrl = journey.baseUrl ?? config.baseUrl
    if (baseUrl === undefined) {
      throw new Error(`Give baseUrl, or set it in ${CONFIG_FILE}`)
    }
    const scope = createScope(journey)
    interpolate(baseUrl, scope)
    await close()
    const connectors = new Connectors({ headed: !headless })
    // The config's connectors are shared by every journey, so the journey file does not repeat them.
    const own = { ...config.connectors, ...journey.connectors }
    const page = Object.entries(own).find(([, connector]) => isPageConnector(connector))?.[0]
    if (!page) {
      journey.connectors = { ...journey.connectors, browser: { builtin: 'playwright' } }
      own.browser = journey.connectors.browser!
    }
    for (const [name, connector] of Object.entries(own)) {
      await connectors.add(name, interpolate(connector, scope))
    }
    const pageName = page ?? 'browser'
    const browser = new Browser(connectors, pageName)
    // The pointer, as in --watch, so that whoever records sees each click. Only in the visible browser that Dejavu starts itself.
    const pageConnector = own[pageName]
    if (!headless && pageConnector && 'builtin' in pageConnector && pageConnector.builtin === 'playwright') {
      browser.showActions(500)
    }
    session = { browser, baseUrl, journey, scope, connectors, ...(edit && { edit }) }
    return session
  }

  /** Runs saved steps as the replay does, checks included. Each one that passes moves from the rest to the draft. */
  const replay = async (count: number): Promise<void> => {
    const { browser, baseUrl, scope, connectors, journey, edit } = current()
    const context = { browser, baseUrl: interpolate(baseUrl, scope), scope, connectors }
    for (let index = 0; index < count && edit!.rest.length; index++) {
      const step = edit!.rest[0]!
      try {
        await runStep(context, step)
      } catch (error) {
        const number = journey.steps.length + 1
        throw new Error(
          `Step ${number}, "${step.name}", fails now. The browser is where it fails:\n${(error as Error).message}`,
        )
      }
      journey.steps.push(edit!.rest.shift()!)
    }
  }

  const runSetup = async (): Promise<void> => {
    const { browser, baseUrl, scope, connectors, journey } = current()
    const context = { browser, baseUrl: interpolate(baseUrl, scope), scope, connectors }
    for (const step of journey.setup ?? []) {
      await runStep(context, step)
    }
  }

  /** The journey's steps, numbered, with a marker where the next recorded step goes. */
  const overview = (): string => {
    const { journey, edit } = current()
    const done = journey.steps.map((step, index) => `${index + 1}. ${step.name}`)
    const rest = (edit?.rest ?? []).map((step, index) => `${journey.steps.length + index + 1}. ${step.name}`)
    return [...done, `   <- the browser is here; a new step goes here`, ...rest].join('\n')
  }

  const refuseLiterals = (value: unknown): string => {
    const { certain, possible } = findLiterals(value, current().scope)
    if (certain.length) {
      throw new Error(`Not recorded. This value changes on every run, so use the variable: ${certain.join('; ')}`)
    }
    return possible.length ? `\nCheck this: ${possible.join('; ')}. Use the variable if that is what you mean.` : ''
  }

  const stepInput = {
    step: { type: 'string', description: 'Step name. A new name starts a new step; the last name adds to it.' },
    description: {
      type: 'string',
      description:
        "What the step proves, in the person's own words, and anything that would help explain a failure later.",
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
          description: { type: 'string', description: "What the journey proves, in the person's own words." },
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
        const { scope, connectors } = await begin({
          name,
          ...(description && { description }),
          ...(own !== undefined && { baseUrl: own }),
          ...(vars && { vars }),
          steps: [],
        })
        const baseUrl = current().baseUrl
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
      name: 'open_journey',
      description:
        "Open a saved journey to edit it: replays its setup and first step in Dejavu's browser, and lists its steps. The recording tools then work at that point. Replaces a draft that was not saved.",
      readOnly: false,
      input: input({ name: { type: 'string', description: 'The journey, as in `dejavu run <name>`.' } }, ['name']),
      run: async ({ name }: { name: string }) => {
        const file = resolve(config.journeys, `${name.replace(/\.journey\.yaml$/, '')}.journey.yaml`)
        const inside = relative(process.cwd(), file)
        if (!existsSync(file)) {
          throw new Error(`There is no ${inside}`)
        }
        const text = readFileSync(file, 'utf8')
        parseJourney(text, inside, config)
        // The file's own fields, without the config's: those stay in the config when it is saved.
        const journey = parseDocument(text).toJS() as Journey
        const original = journey.steps
        await begin({ ...journey, steps: [] }, { file, text, original, rest: [...original] })
        await runSetup()
        await replay(1)
        return `Opened ${inside}. Its first step has run.\n\n${overview()}\n\n${await look(current().browser)}`
      },
    },
    {
      name: 'go_to_step',
      description:
        'In a journey opened with open_journey, move to just before step `step`, replaying the steps before it. Later steps run from where the browser is; earlier ones start a new browser and replay from the start. To add to step N, go to step N + 1: then N is the last step. Use the number after the last step to go to the end.',
      readOnly: false,
      input: input({ step: { type: 'integer', minimum: 1 } }, ['step']),
      run: async ({ step }: { step: number }) => {
        const { journey, edit } = current()
        if (!edit) {
          throw new Error('Open a journey with open_journey first')
        }
        const all = [...journey.steps, ...edit.rest]
        if (step > all.length + 1) {
          throw new Error(`The journey has ${all.length} steps`)
        }
        if (step - 1 < journey.steps.length) {
          // Back: the page can not go back, so start again.
          const { steps, ...head } = journey
          await begin({ ...head, steps: [] }, { ...edit, rest: all })
          await runSetup()
        }
        await replay(step - 1 - current().journey.steps.length)
        return `${overview()}\n\n${await look(current().browser)}`
      },
    },
    {
      name: 'remove_step',
      description:
        'In a journey opened with open_journey, remove the step right after where the browser is, without running it. To change a step: go_to_step to it, remove it, then record it again under the same name.',
      readOnly: false,
      input: input({ step: { type: 'integer', minimum: 1 } }, ['step']),
      run: async ({ step }: { step: number }) => {
        const { journey, edit } = current()
        if (!edit) {
          throw new Error('Open a journey with open_journey first')
        }
        if (step !== journey.steps.length + 1 || !edit.rest.length) {
          throw new Error(
            `Only the step after the browser, step ${journey.steps.length + 1}, can be removed. Use go_to_step ${step} first`,
          )
        }
        const removed = edit.rest.shift()!
        return `Removed "${removed.name}".\n\n${overview()}`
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
        const { browser, scope } = current()
        const { step, save } = draftStep(about)
        if (step.expect || step.capture) {
          throw new Error('This step already has checks, and those run after its actions. Start a new step')
        }
        const hint = refuseLiterals(action)
        // Like the replay, keep the responses from the step's first action on, for `response` checks.
        if (!step.do?.length) {
          await browser.listen()
        }
        await browser.act(interpolate(action, scope), interpolate(current().baseUrl, scope))
        step.do ??= []
        step.do.push(action)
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
        if (mismatches.length) {
          throw new Error(
            `Not recorded. ${formatFailure({ message: 'The check fails now', mismatches, ...('response' in found && { response: found.response }) })}`,
          )
        }
        step.expect ??= {}
        step.expect.ui ??= []
        step.expect.ui.push(check)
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
        if (step.expect?.backend) {
          throw new Error('This step already has backend checks, and those run last. Start a new step')
        }
        const value = await browser.capture(interpolate(capture, scope))
        step.capture ??= {}
        step.capture[name] = capture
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
        if (isPageConnector(connector)) {
          throw new Error('The journey already has its page connector')
        }
        if (connectors.list().some((known) => known.name === name)) {
          throw new Error(`"${name}" is already connected`)
        }
        const tools = await connectors.add(name, interpolate(connector, scope))
        journey.connectors ??= {}
        journey.connectors[name] = connector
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
        if (failure) {
          throw new Error(`Not recorded. ${formatFailure(failure)}`)
        }
        step.expect ??= {}
        step.expect.backend ??= []
        step.expect.backend.push(check)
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
        if (!step) {
          throw new Error('There is no step to undo')
        }
        const captures = [step.capture, ...(step.expect?.backend ?? []).map(({ capture }) => capture)]
        for (const name of captures.flatMap((capture) => Object.keys(capture ?? {}))) {
          delete scope.captured[name]
        }
        const url = await current().browser.run('async (page) => page.url()')
        return { removed: step.name, steps: journey.steps.map(({ name }) => name), url }
      },
    },
    {
      name: 'save_journey',
      description:
        'Validate the draft and write it to a *.journey.yaml file in the project. For a journey opened with open_journey, leave out path: it first replays the steps after the browser, and saves to the same file only if they pass.',
      readOnly: false,
      input: input(
        {
          path: {
            type: 'string',
            description: `File name that ends in .journey.yaml. It goes in the journeys folder from ${CONFIG_FILE}.`,
          },
          overwrite: { type: 'boolean', default: false },
        },
        [],
      ),
      run: async ({ path, overwrite = false }: { path?: string; overwrite?: boolean }) => {
        const { edit } = current()
        if (edit && (path === undefined || resolve(config.journeys, path) === edit.file)) {
          const inside = relative(process.cwd(), edit.file)
          // A change in the middle can break a later step: those run first, and nothing is saved if one fails.
          await replay(edit.rest.length)
          const { browser, baseUrl, scope, connectors, journey } = current()
          for (const step of journey.teardown ?? []) {
            await runStep({ browser, baseUrl: interpolate(baseUrl, scope), scope, connectors }, step).catch(() => {})
          }
          const yaml = editedText(edit.text, edit.original, journey.steps)
          parseJourney(yaml, inside, config)
          writeFileSync(edit.file, yaml)
          const name = relative(config.journeys, edit.file).replace(/\.journey\.yaml$/, '')
          await close()
          return `Every step passed, and ${inside} is saved. Replay it with: npx dejavu run ${name}\n\n${yaml}`
        }
        if (path === undefined) {
          throw new Error('Give path')
        }
        const file = resolve(config.journeys, path)
        const project = relative(config.root, file)
        if (project.startsWith('..') || isAbsolute(project)) {
          throw new Error('The path must be inside the project')
        }
        const inside = relative(process.cwd(), file)
        if (!file.endsWith('.journey.yaml')) {
          throw new Error('The file name must end in .journey.yaml')
        }
        if (existsSync(file) && !overwrite) {
          throw new Error(`${inside} already exists. Set overwrite to replace it`)
        }
        const { steps, ...head } = current().journey
        const yaml = toYaml({ ...head, steps })
        parseJourney(yaml, inside, config)
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, yaml)
        const name = relative(config.journeys, file).replace(/\.journey\.yaml$/, '')
        return `Saved ${inside}. Replay it with: npx dejavu run ${name}\n\n${yaml}`
      },
    },
  ]

  // Whatever goes back to the agent, page snapshots and errors too, has the secrets masked.
  return defineServer(
    'dejavu',
    maskTools(tools, () => secretsFor(session?.journey, config.envKeys)),
    { instructions, close },
  )
}
