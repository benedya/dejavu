import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { storedZip } from './browser.js'
import { CONFIG_FILE } from './config.js'

const PACKAGE = fileURLToPath(new URL('..', import.meta.url))
const posix = (path: string) => path.split('\\').join('/')

/** Adds Dejavu to an app: the config, the journeys folder, git ignores and editor completion. Returns what it did. */
export function init(root: string, { baseUrl, journeys }: { baseUrl: string; journeys: string }): string[] {
  const done: string[] = []
  const schemas = posix(relative(root, join(PACKAGE, 'schema')))
  const local = schemas.startsWith('.') ? schemas : `./${schemas}`

  const config = join(root, CONFIG_FILE)
  if (existsSync(config)) done.push(`${CONFIG_FILE} already exists, left as it is`)
  else {
    writeFileSync(
      config,
      [
        `# yaml-language-server: $schema=${schemas}/config.schema.json`,
        '# What every journey of this app shares. A journey can add a connector, or replace one with the same name.',
        `baseUrl: ${baseUrl}`,
        `journeys: ${journeys}`,
        'connectors:',
        "  browser: { builtin: playwright }   # Microsoft's Playwright MCP drives the page",
        '  # db: { mcp: { url: "http://localhost:3100/mcp" } }   # any MCP server, for example OctoQuery for the database',
        '',
      ].join('\n'),
    )
    done.push(`Wrote ${CONFIG_FILE}`)
  }

  const folder = join(root, journeys)
  if (!existsSync(folder)) {
    mkdirSync(folder, { recursive: true })
    done.push(`Made ${journeys}/`)
  }

  const ignore = join(root, '.gitignore')
  const present = existsSync(ignore) ? readFileSync(ignore, 'utf8') : ''
  const missing = ['dejavu-report/', '.dejavu/', '.env.dejavu'].filter((line) => !present.split('\n').includes(line))
  if (missing.length) {
    writeFileSync(ignore, `${present}${present && !present.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`)
    done.push(`Added ${missing.join(' and ')} to .gitignore`)
  }

  // VS Code with the YAML extension then completes and checks journeys, without a $schema line in each file.
  const settings = join(root, '.vscode', 'settings.json')
  try {
    const current = existsSync(settings) ? (JSON.parse(readFileSync(settings, 'utf8')) as Record<string, unknown>) : {}
    const yamlSchemas = (current['yaml.schemas'] ?? {}) as Record<string, unknown>
    current['yaml.schemas'] = {
      ...yamlSchemas,
      [`${local}/journey.schema.json`]: '*.journey.yaml',
      [`${local}/config.schema.json`]: CONFIG_FILE,
    }
    mkdirSync(join(root, '.vscode'), { recursive: true })
    writeFileSync(settings, `${JSON.stringify(current, null, 2)}\n`)
    done.push('Set the journey schema in .vscode/settings.json')
  } catch {
    done.push('.vscode/settings.json is not plain JSON, so the schema was not added there')
  }
  return done
}

/** The record-journey skill as a zip, to upload in Claude. */
export function writeSkill(file: string): void {
  const base = join(PACKAGE, 'skills')
  const walk = (folder: string): string[] =>
    readdirSync(folder).flatMap((name) => {
      const path = join(folder, name)
      if (name === '.DS_Store') return []
      return statSync(path).isDirectory() ? walk(path) : [path]
    })
  const entries = walk(join(base, 'record-journey')).map(
    (path) => [posix(relative(base, path)), readFileSync(path)] as [string, Buffer],
  )
  writeFileSync(file, storedZip(entries))
}
