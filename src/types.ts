export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type Scalar = string | number | boolean | null

export interface Matcher {
  equals?: Json
  contains?: Scalar
  matches?: string
  count?: number
  exists?: true
  absent?: true
  gt?: number | string
  lt?: number | string
}

export interface Target {
  role?: string
  name?: string
  label?: string
  testId?: string
  text?: string
  css?: string
  exact?: boolean
  hasText?: string
  nth?: number
  within?: Target
}

/** Exactly one key is set. The schema enforces it. */
export interface Action {
  goto?: string
  click?: Target
  fill?: Target & { value: string | number }
  select?: Target & { value: string | number }
  press?: Target & { key: string }
  mcp?: ToolCall
}

export type TextMatcher = Pick<Matcher, 'equals' | 'contains' | 'matches'>

/** A response to a request that the page made during the step. */
export interface ResponseCheck {
  method?: string
  url: string | TextMatcher
  status?: Matcher | Scalar
  body?: Record<string, Matcher | Scalar>
}

/** Exactly one check is set, plus an optional `within`. */
export interface UiCheck {
  visible?: Target
  hidden?: Target
  text?: Target & TextMatcher
  count?: Target & { equals?: number; min?: number; max?: number }
  url?: TextMatcher
  response?: ResponseCheck
  mcp?: ToolCall
  within?: string
}

export interface Capture {
  from: 'url' | 'text' | 'value' | 'attribute' | 'mcp'
  target?: Target
  call?: ToolCall
  attribute?: string
  regex?: string
}

export interface ToolCall {
  connector: string
  tool: string
  args?: Record<string, Json>
}

export interface BackendCheck extends ToolCall {
  expect: Record<string, Matcher | Scalar>
  within?: string
  capture?: Record<string, string>
}

export interface Step {
  name: string
  description?: string
  call?: ToolCall[]
  do?: Action[]
  expect?: { ui?: UiCheck[]; backend?: BackendCheck[] }
  capture?: Record<string, Capture>
}

export type Connector =
  | { mcp: { command: string; args?: string[]; env?: Record<string, string>; cwd?: string }; page?: boolean }
  | { mcp: { url: string; headers?: Record<string, string> }; page?: boolean }
  | { builtin: 'http'; url: string }
  | { builtin: 'playwright' }

export interface Journey {
  $schema?: string
  name: string
  description?: string
  /** Always set once loaded: the journey's own, or the one in dejavu/config.yaml. */
  baseUrl?: string
  connectors?: Record<string, Connector>
  vars?: Record<string, Scalar>
  setup?: Step[]
  steps: Step[]
  teardown?: Step[]
}

/** The connector that drives the browser: the built-in Playwright MCP, or another server marked `page: true`. */
export const isPageConnector = (connector: Connector): boolean =>
  ('mcp' in connector && connector.page === true) || ('builtin' in connector && connector.builtin === 'playwright')
