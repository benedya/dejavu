import type { Connector } from '#types/connector'
import type { Scalar } from '#types/scalar'
import type { Step } from '#types/step'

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
