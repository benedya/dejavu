import type { Connector } from '#types/connector'

export interface ConfigFile {
  $schema?: string
  baseUrl?: string
  journeys?: string
  reportDir?: string
  connectors?: Record<string, Connector>
  http?: { port?: number; tokenFile?: string }
}
