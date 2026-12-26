import { writeFileSync } from 'node:fs'
import { configSchema, journeySchema } from '../dist/schema.js'

writeFileSync(new URL('../schema/journey.schema.json', import.meta.url), JSON.stringify(journeySchema, null, 2) + '\n')
writeFileSync(new URL('../schema/config.schema.json', import.meta.url), JSON.stringify(configSchema, null, 2) + '\n')
