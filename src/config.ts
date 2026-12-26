import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { Connector } from './types.js'

/** The app's own settings for Dejavu. It sits in the app's root, next to package.json. */
export const CONFIG_FILE = 'dejavu.config.yaml'

export interface ConfigFile {
  $schema?: string
  baseUrl?: string
  journeys?: string
  reportDir?: string
  connectors?: Record<string, Connector>
  http?: { port?: number; tokenFile?: string }
}

/** The settings with every default filled in, and every path absolute. */
export interface Config {
  /** The config file, or undefined when the app has none. */
  file?: string
  /** The app's root: the config file's folder, or the current folder. */
  root: string
  baseUrl?: string
  connectors: Record<string, Connector>
  /** The names in the app's .env.dejavu. Their values are hidden from every report and from the recording agent. */
  envKeys: string[]
  journeys: string
  reportDir: string
  http: { port: number; tokenFile: string }
}

/** Looks in the folder and then in each parent, the way git finds .git. */
export function findConfigFile(from: string): string | undefined {
  for (let folder = resolve(from); ; folder = dirname(folder)) {
    const file = join(folder, CONFIG_FILE)
    if (existsSync(file)) return file
    if (dirname(folder) === folder) return undefined
  }
}

export function resolveConfig(
  file: string | undefined,
  raw: ConfigFile = {},
  fallbackRoot = process.cwd(),
  envKeys: string[] = [],
): Config {
  const root = file ? dirname(file) : resolve(fallbackRoot)
  return {
    file,
    root,
    baseUrl: raw.baseUrl,
    connectors: raw.connectors ?? {},
    envKeys,
    journeys: resolve(root, raw.journeys ?? 'journeys'),
    reportDir: resolve(root, raw.reportDir ?? 'dejavu-report'),
    http: { port: raw.http?.port ?? 3333, tokenFile: resolve(root, raw.http?.tokenFile ?? '.dejavu/token') },
  }
}

/**
 * The app's test data, such as users and passwords, as NAME=value lines. Git ignores it, the environment wins over it,
 * and its values never show in a report or to the agent.
 */
export const ENV_FILE = '.env.dejavu'

export const readConfigText = (file: string) => readFileSync(file, 'utf8')
