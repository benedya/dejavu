/** What the CLI hands to the Playwright process, through one environment variable. */
export interface RunOptions {
  files: string[]
  root: string
  reportDir: string
  headed: boolean
  /** Milliseconds to wait after each action, so a person can follow along. */
  delay: number
  workers?: number
  retries: number
}

const VARIABLE = 'DEJAVU_RUN'
export const encodeOptions = (options: RunOptions) => ({ [VARIABLE]: JSON.stringify(options) })
export const readOptions = (): RunOptions => {
  const value = process.env[VARIABLE]
  if (!value) {
    throw new Error('Start journeys with `dejavu run`, not with Playwright directly')
  }
  return JSON.parse(value) as RunOptions
}
