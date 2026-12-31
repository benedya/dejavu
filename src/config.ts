import { existsSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Config } from '#types/config'
import type { ConfigFile } from '#types/config-file'

/** Everything Dejavu keeps in an app is in this folder, in the app's root: the config, journeys, test data and reports. */
export const FOLDER = 'dejavu'
const CONFIG_NAME = 'config.yaml'
/** The app's own settings for Dejavu, as messages name it. */
export const CONFIG_FILE = `${FOLDER}/${CONFIG_NAME}`

/**
 * Looks for dejavu/config.yaml in the folder and then in each parent, the way git finds .git. Inside the dejavu folder,
 * its own config.yaml counts too.
 */
export function findConfigFile(from: string): string | undefined {
  for (let folder = resolve(from); ; folder = dirname(folder)) {
    const file = join(folder, FOLDER, CONFIG_NAME)
    if (existsSync(file)) {
      return file
    }
    if (basename(folder) === FOLDER && existsSync(join(folder, CONFIG_NAME))) {
      return join(folder, CONFIG_NAME)
    }
    if (dirname(folder) === folder) {
      return undefined
    }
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
    reportDir: resolve(root, raw.reportDir ?? 'report'),
    http: { port: raw.http?.port ?? 3333, tokenFile: resolve(root, raw.http?.tokenFile ?? '.token') },
  }
}

/**
 * The app's test data, such as users and passwords, as NAME=value lines, in the dejavu folder. Git ignores it, the
 * environment wins over it, and its values never show in a report or to the agent.
 */
export const ENV_NAME = '.env'
export const ENV_FILE = `${FOLDER}/${ENV_NAME}`

/** What git should ignore in the dejavu folder. */
export const IGNORED = ['report/', '.token', '.env']
