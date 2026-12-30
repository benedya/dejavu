import type { Connector } from './connector.js'
import type { Scalar } from './scalar.js'
import type { Step } from './step.js'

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
