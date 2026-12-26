import { readFileSync } from 'node:fs'

const read = (file: string) => readFileSync(new URL(`../skills/record-journey/${file}`, import.meta.url), 'utf8')

/** The whole skill in one text, because an agent that gets it from a tool cannot open the files it links to. */
export const guide = () => [read('SKILL.md'), read('references/step-example.md')].join('\n')

// Clients may cut long instructions short, so the guide itself comes from a tool.
export const instructions = 'Records user journeys as tests. Call get_started before anything else.'
