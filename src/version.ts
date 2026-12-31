import { readFileSync } from 'node:fs'

/** Dejavu's version, from its package.json, so that `npm version` is the only place to change it. */
export const VERSION: string = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
