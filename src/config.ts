import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import type { Config } from './types/config.js'
import type { ConfigFile } from './types/config-file.js'

/** Everything Dejavu keeps in an app is in this folder, in the app's root: the config, journeys, test data and reports. */
export const FOLDER = 'dejavu'
const CONFIG_NAME = 'config.yaml'
/** The app's own settings for Dejavu, as messages name it. */
export const CONFIG_FILE = `${FOLDER}/${CONFIG_NAME}`
/** Where the config used to be, so an older app is told how to move. */
const OLD_CONFIG_FILE = 'dejavu.config.yaml'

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
    if (existsSync(join(folder, OLD_CONFIG_FILE))) {
      throw new Error(
        `${join(folder, OLD_CONFIG_FILE)} is from an older Dejavu, which now keeps everything in a ${FOLDER}/ folder. Move it to ${CONFIG_FILE}, the journeys to ${FOLDER}/journeys, and .env.dejavu to ${FOLDER}/.env. Then delete dejavu-report/ and move .dejavu/token to ${FOLDER}/.token`,
      )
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

export const readConfigText = (file: string) => readFileSync(file, 'utf8')
