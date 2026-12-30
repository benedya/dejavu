import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { ENV_FILE } from './config.js'
import type { Config } from './types/config.js'

const read = (file: string) => readFileSync(new URL(`../skills/record-journey/${file}`, import.meta.url), 'utf8')

/** The whole skill in one text, because an agent that gets it from a tool cannot open the files it links to. */
export const guide = () => [read('SKILL.md'), read('references/step-example.md')].join('\n')

/** The journeys in the journeys folder, by the name that `dejavu run` takes. */
function savedJourneys(folder: string): string[] {
  if (!existsSync(folder)) {
    return []
  }
  return (readdirSync(folder, { recursive: true }) as string[])
    .filter((file) => file.endsWith('.journey.yaml'))
    .map((file) => file.replaceAll('\\', '/').replace(/\.journey\.yaml$/, ''))
    .sort()
}

/** What the app gives the recording agent: its saved journeys, and the names in dejavu/.env, never their values. */
export function appGuide(config: Pick<Config, 'envKeys' | 'journeys'>): string {
  const lines: string[] = []
  const saved = savedJourneys(config.journeys)
  if (saved.length) {
    lines.push('Saved journeys, which open_journey opens for editing:', ...saved.map((name) => `- ${name}`), '')
  }
  if (config.envKeys.length) {
    lines.push(
      `Test data from ${ENV_FILE}, such as users and passwords. Type these as they are written here, never ask for their values: Dejavu fills them in and hides them.`,
      ...config.envKeys.map((key) => `- \${env.${key}}`),
    )
  }
  return lines.join('\n')
}

// Clients may cut long instructions short, so the guide itself comes from a tool.
export const instructions = 'Records user journeys as tests. Call get_started before anything else.'
