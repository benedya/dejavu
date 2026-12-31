import type { Connector } from '#types/connector'

/** The settings with every default filled in, and every path absolute. */
export interface Config {
  /** The config file, or undefined when the app has none. */
  file?: string
  /** The app's root: the config file's folder, or the current folder. */
  root: string
  baseUrl?: string
  connectors: Record<string, Connector>
  /** The names in the app's dejavu/.env. Their values are hidden from every report and from the recording agent. */
  envKeys: string[]
  journeys: string
  reportDir: string
  http: { port: number; tokenFile: string }
}
