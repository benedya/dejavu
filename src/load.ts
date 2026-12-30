import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { parseEnv } from 'node:util'
import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv'
import { isNode, LineCounter, parseDocument } from 'yaml'
import { CONFIG_FILE, ENV_NAME, findConfigFile, resolveConfig } from './config.js'
import { references } from './interpolate.js'
import { configSchema, definitions, journeySchema } from './schema.js'
import type { Config } from './types/config.js'
import type { ConfigFile } from './types/config-file.js'
import { isPageConnector } from './types/connector.js'
import type { Journey } from './types/journey.js'
import type { Step } from './types/step.js'

const ajv = new Ajv({ allErrors: true, strict: false, verbose: true })
const validateJourney = ajv.compile(journeySchema)
const validateConfig = ajv.compile(configSchema)

/** Old field names, so that an older journey gets told what to write instead. */
const RENAMED: Record<string, string> = { sources: 'connectors', source: 'connector' }

export interface Problem {
  path: (string | number)[]
  message: string
}

export class InvalidJourney extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('\n'))
    this.name = 'InvalidJourney'
  }
}

/** Built-in connectors that were removed, and what to use instead. */
const REMOVED: Record<string, string> = {
  mailpit:
    'mailpit is no longer built in. Check emails through an MCP server for your mail system, added as { mcp: { command } } or { mcp: { url } }',
  postgres:
    'postgres is no longer built in. Check the database through an MCP server such as OctoQuery (https://github.com/benedya/octoquery): db: { mcp: { url: "http://localhost:3100/mcp" } }',
}

function describe(error: ErrorObject, root: unknown): Problem {
  const path = error.instancePath
    .split('/')
    .slice(1)
    .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'))
    .map((part) => (/^\d+$/.test(part) ? Number(part) : part))
  const params = error.params as Record<string, unknown>
  switch (error.keyword) {
    case 'additionalProperties': {
      const field = String(params.additionalProperty)
      const renamed = RENAMED[field]
      return { path: [...path, field], message: renamed ? `is now called ${renamed}` : 'unknown field' }
    }
    case 'oneOf': {
      const keys = (error.schema as { required: string[] }[]).map((option) => option.required[0])
      return { path, message: `needs exactly one of ${keys.join(', ')}` }
    }
    case 'anyOf':
      return { path, message: 'does not have a valid form' }
    case 'enum': {
      const value = path.reduce<unknown>(
        (at, part) => (at as Record<string | number, unknown> | undefined)?.[part],
        root,
      )
      if (path.at(-1) === 'builtin' && typeof value === 'string' && REMOVED[value]) {
        return { path, message: REMOVED[value] }
      }
      return { path, message: `must be one of ${(params.allowedValues as unknown[]).join(', ')}` }
    }
    default:
      return { path, message: error.message ?? 'is not valid' }
  }
}

function schemaProblems(validate: ValidateFunction, value: unknown): Problem[] {
  if (validate(value)) {
    return []
  }
  const errors = validate.errors!
  return errors
    .filter(
      (error) =>
        // "needs exactly one of" already covers the options inside it.
        !/\/oneOf\/\d+\//.test(error.schemaPath) &&
        // "does not have a valid form" adds nothing once a deeper error says why.
        (error.keyword !== 'anyOf' ||
          !errors.some((other) => other !== error && other.instancePath.startsWith(`${error.instancePath}/`))) &&
        // A missing new field is explained by the old one, which says it was renamed.
        !(
          error.keyword === 'required' &&
          errors.some(
            (other) =>
              other.keyword === 'additionalProperties' &&
              other.instancePath === error.instancePath &&
              RENAMED[String(other.params.additionalProperty)] === error.params.missingProperty,
          )
        ),
    )
    .map((error) => describe(error, value))
    .filter((problem, _, all) => {
      // A removed built-in says what to use instead. The other ways the entry does not fit add nothing.
      const removed = all.find((other) => Object.values(REMOVED).includes(other.message))
      if (!removed || problem === removed) {
        return true
      }
      const entry = String(removed.path.slice(0, -1))
      return !(String(problem.path) === entry || String(problem.path).startsWith(`${entry},`))
    })
    .filter(
      (problem, index, all) =>
        all.findIndex((other) => other.message === problem.message && String(other.path) === String(problem.path)) ===
        index,
    )
}

/** Checks one part of a journey, such as a uiCheck, against its schema. Throws with a readable message. */
export function assertValid(definition: string, value: unknown): void {
  const id = `#${definition}`
  const validate = ajv.getSchema(id) ?? ajv.compile({ $id: id, $ref: `#/definitions/${definition}`, definitions })
  const problems = schemaProblems(validate, value)
  if (problems.length) {
    throw new Error(problems.map(({ path, message }) => `${formatPath(path) || definition}: ${message}`).join('\n'))
  }
}

/** Rules that a JSON Schema cannot express: names that must exist, and variables used before they are set. */
export function semanticProblems(journey: Journey): Problem[] {
  const problems: Problem[] = []
  const captured = new Set<string>()
  const vars = new Set<string>()

  const checkReferences = (value: unknown, path: Problem['path'], allowed = ['env', 'run', 'vars', 'captured']) => {
    const add = (message: string) => problems.push({ path, message })
    try {
      for (const { space, key } of references(value)) {
        if (!allowed.includes(space)) {
          add(`\${${space}.${key}} cannot be used here`)
        } else if (space === 'run' && key !== 'id') {
          add(`\${run.${key}} does not exist. Only run.id does`)
        } else if (space === 'vars' && !vars.has(key)) {
          add(`\${vars.${key}} is not defined in vars before this point`)
        } else if (space === 'captured' && !captured.has(key)) {
          add(`\${captured.${key}} is not captured before this point`)
        }
      }
    } catch (error) {
      add((error as Error).message)
    }
  }
  const checkConnector = (name: string, path: Problem['path']) => {
    if (!Object.hasOwn(journey.connectors ?? {}, name)) {
      problems.push({ path: [...path, 'connector'], message: `"${name}" is not listed in connectors` })
    }
  }
  const pages = Object.entries(journey.connectors ?? {}).filter(([, connector]) => isPageConnector(connector))
  if (pages.length > 1) {
    problems.push({
      path: ['connectors'],
      message: `has ${pages.length} page connectors (${pages.map(([name]) => name).join(', ')}). Keep one`,
    })
  }
  // Actions, page checks and captures all go through the page connector, so a journey that has them needs one.
  const checkPage = (path: Problem['path'], direct?: string) => {
    if (direct === undefined) {
      needsPage = true
    } else {
      checkConnector(direct, path)
      if (pages.length && !pages.some(([name]) => name === direct)) {
        problems.push({ path: [...path, 'connector'], message: `"${direct}" is not the page connector` })
      }
    }
  }
  let needsPage = false
  const checkRegex = (pattern: string | undefined, path: Problem['path']) => {
    if (pattern === undefined) {
      return
    }
    try {
      new RegExp(pattern.replace(/\$\{[^}]*\}/g, 'x'))
    } catch (error) {
      problems.push({ path, message: (error as Error).message })
    }
  }

  const checkStep = (step: Step, path: Problem['path']) => {
    if (
      !step.call?.length &&
      !step.do?.length &&
      !step.expect?.ui?.length &&
      !step.expect?.backend?.length &&
      !step.capture
    ) {
      problems.push({ path, message: 'does nothing. Add do, expect or capture' })
    }
    step.call?.forEach((call, index) => {
      checkConnector(call.connector, [...path, 'call', index])
      checkReferences(call, [...path, 'call', index])
    })
    step.do?.forEach((action, index) => {
      checkReferences(action, [...path, 'do', index])
      checkPage([...path, 'do', index], action.mcp?.connector)
    })
    step.expect?.ui?.forEach((check, index) => {
      const at = [...path, 'expect', 'ui', index]
      checkReferences(check, at)
      checkPage(at, check.mcp?.connector)
      for (const kind of ['text', 'count'] as const) {
        const rules = kind === 'text' ? ['equals', 'contains', 'matches'] : ['equals', 'min', 'max']
        if (check[kind] && !rules.some((rule) => rule in check[kind]!)) {
          problems.push({ path: [...at, kind], message: `needs ${rules.join(', ')}, or several of them` })
        }
      }
      checkRegex(check.text?.matches, [...at, 'text', 'matches'])
      checkRegex(check.url?.matches, [...at, 'url', 'matches'])
    })
    for (const [name, capture] of Object.entries(step.capture ?? {})) {
      const at = [...path, 'capture', name]
      checkReferences(capture, at)
      checkRegex(capture.regex, [...at, 'regex'])
      if (capture.from === 'mcp') {
        if (capture.call) {
          checkPage([...at, 'call'], capture.call.connector)
        } else {
          problems.push({ path: at, message: 'needs a call' })
        }
      } else if (capture.from !== 'url' && !capture.target) {
        problems.push({ path: at, message: 'needs a target' })
      }
      if (capture.from !== 'mcp') {
        checkPage(at)
      }
      if (capture.from === 'attribute' && !capture.attribute) {
        problems.push({ path: at, message: 'needs an attribute' })
      }
      captured.add(name)
    }
    step.expect?.backend?.forEach((check, index) => {
      const at = [...path, 'expect', 'backend', index]
      checkConnector(check.connector, at)
      checkReferences({ args: check.args, expect: check.expect }, at)
      for (const [field, matcher] of Object.entries(check.expect)) {
        if (matcher && typeof matcher === 'object') {
          checkRegex(matcher.matches, [...at, 'expect', field, 'matches'])
        }
      }
      for (const name of Object.keys(check.capture ?? {})) {
        captured.add(name)
      }
    })
  }

  checkReferences(journey.baseUrl, ['baseUrl'], ['env'])
  checkReferences(journey.connectors, ['connectors'], ['env'])
  for (const [name, value] of Object.entries(journey.vars ?? {})) {
    checkReferences(value, ['vars', name], ['env', 'run', 'vars'])
    vars.add(name)
  }
  for (const phase of ['setup', 'steps', 'teardown'] as const) {
    journey[phase]?.forEach((step, index) => checkStep(step, [phase, index]))
  }
  if (needsPage && !pages.length) {
    problems.unshift({
      path: journey.connectors ? ['connectors'] : [],
      message:
        'needs a page connector, because Dejavu acts on the page through Playwright MCP. Add one, for example: connectors: { browser: { builtin: playwright } }',
    })
  }
  return problems
}

/** ${env.X} without a default and without a value. Checked before a run, not while validating. */
export function missingEnv(journey: Journey, env: NodeJS.ProcessEnv): string[] {
  const missing = references(journey).filter(
    ({ space, key, fallback }) => space === 'env' && fallback === undefined && !env[key],
  )
  return [...new Set(missing.map(({ key }) => key))]
}

const formatPath = (path: Problem['path']) =>
  path.reduce<string>((text, part) => {
    if (typeof part === 'number') {
      return `${text}[${part}]`
    }
    return text ? `${text}.${part}` : part
  }, '')

/** What a journey takes from the app's config when it does not say it itself. */
export type Defaults = Pick<Config, 'baseUrl' | 'connectors'>

/** A journey's own connectors come on top of the config's, and one with the same name replaces it. */
export function applyDefaults(journey: Journey, defaults?: Defaults): Journey {
  if (!defaults) {
    return journey
  }
  const connectors = { ...defaults.connectors, ...journey.connectors }
  const baseUrl = journey.baseUrl ?? defaults.baseUrl
  return {
    ...journey,
    ...(baseUrl !== undefined && { baseUrl }),
    ...(Object.keys(connectors).length && { connectors }),
  }
}

function parseYaml<T>(text: string, file: string, check: (value: T) => Problem[]): T {
  const lines = new LineCounter()
  const document = parseDocument(text, { lineCounter: lines })
  if (document.errors.length) {
    throw new InvalidJourney(document.errors.map((error) => `${file}: ${error.message}`))
  }
  const value = document.toJS() as T
  const problems = check(value)
  if (problems.length) {
    const locate = (path: Problem['path']): string => {
      for (let length = path.length; length > 0; length--) {
        const node = document.getIn(path.slice(0, length), true)
        if (isNode(node) && node.range) {
          return `:${lines.linePos(node.range[0]).line}`
        }
      }
      return ''
    }
    throw new InvalidJourney(
      problems.map(({ path, message }) => {
        const where = formatPath(path)
        return `${file}${locate(path)}: ${where ? `${where}: ` : ''}${message}`
      }),
    )
  }
  return value
}

/** Parses a journey and fills in what the app's config gives every journey. Throws InvalidJourney with every problem. */
export function parseJourney(text: string, file: string, defaults?: Defaults): Journey {
  let journey: Journey | undefined
  parseYaml<Journey>(text, file, (raw) => {
    const invalid = schemaProblems(validateJourney, raw)
    if (invalid.length) {
      return invalid
    }
    journey = applyDefaults(raw, defaults)
    if (journey.baseUrl === undefined) {
      return [{ path: [], message: `needs baseUrl, here or in ${CONFIG_FILE}` }]
    }
    return semanticProblems(journey)
  })
  return journey!
}

/** Loads the app's dejavu/.env into the environment, without replacing what is set there. Returns its names. */
function loadEnvFile(root: string): string[] {
  const file = join(root, ENV_NAME)
  if (!existsSync(file)) {
    return []
  }
  const values = parseEnv(readFileSync(file, 'utf8'))
  for (const [key, value] of Object.entries(values)) {
    if (process.env[key] === undefined) {
      process.env[key] = value
    }
  }
  return Object.keys(values)
}

const configs = new Map<string, Config>()

/** The config that applies in a folder: the nearest dejavu/config.yaml above it, or the defaults. */
export function loadConfig(from = process.cwd()): Config {
  const file = findConfigFile(from)
  const key = file ?? `none:${from}`
  let config = configs.get(key)
  if (!config) {
    const shown = file && relative(process.cwd(), file)
    const raw = file
      ? parseYaml<ConfigFile>(readFileSync(file, 'utf8'), shown!, (value) =>
          schemaProblems(validateConfig, value ?? {}),
        )
      : {}
    // Only the dejavu folder's .env: an app's own .env in its root may hold anything.
    config = resolveConfig(file, raw ?? {}, from, file ? loadEnvFile(dirname(file)) : [])
    configs.set(key, config)
  }
  return config
}

export const loadJourney = (file: string): Journey =>
  parseJourney(readFileSync(file, 'utf8'), file, loadConfig(dirname(file)))
