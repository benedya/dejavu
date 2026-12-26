import { readFileSync } from 'node:fs'
import { ENV_FILE, type Config } from './config.js'

const read = (file: string) => readFileSync(new URL(`../skills/record-journey/${file}`, import.meta.url), 'utf8')

/** The whole skill in one text, because an agent that gets it from a tool cannot open the files it links to. */
export const guide = () => [read('SKILL.md'), read('references/step-example.md')].join('\n')

/** What the app gives the recording agent: the names in dejavu/.env, never their values. */
export function appGuide(config: Pick<Config, 'envKeys'>): string {
  const lines: string[] = []
  if (config.envKeys.length)
    lines.push(
      `Test data from ${ENV_FILE}, such as users and passwords. Type these as they are written here, never ask for their values: Dejavu fills them in and hides them.`,
      ...config.envKeys.map((key) => `- \${env.${key}}`),
    )
  return lines.join('\n')
}

// Clients may cut long instructions short, so the guide itself comes from a tool.
export const instructions = 'Records user journeys as tests. Call get_started before anything else.'
