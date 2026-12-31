import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CONFIG_FILE, FOLDER, IGNORED } from '#config'

const PACKAGE = fileURLToPath(new URL('..', import.meta.url))
const NAME: string = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')).name
const posix = (path: string) => path.split('\\').join('/')

/** Adds Dejavu to an app, all inside its dejavu folder: the config, journeys and git ignores. Returns what it did. */
export function init(root: string, { baseUrl, journeys }: { baseUrl: string; journeys: string }): string[] {
  const done: string[] = []
  const folder = join(root, FOLDER)
  mkdirSync(folder, { recursive: true })
  // The app's node_modules/@benedya/dejavu when Dejavu is installed there: pnpm keeps the real files under a path that
  // changes with each version, and the editor should not lose the schema on an update.
  const installed = join(root, 'node_modules', ...NAME.split('/'), 'schema')
  const schemas = posix(relative(folder, existsSync(installed) ? installed : join(PACKAGE, 'schema')))
  const shown = (path: string) => posix(relative(root, path))

  const config = join(root, CONFIG_FILE)
  if (existsSync(config)) {
    done.push(`${CONFIG_FILE} already exists, left as it is`)
  } else {
    writeFileSync(
      config,
      [
        `# yaml-language-server: $schema=${schemas}/config.schema.json`,
        '# What every journey of this app shares. A journey can add a connector, or replace one with the same name.',
        '# Paths are from this folder. Test data, such as users and passwords, goes in .env next to this file.',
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

  const journeysFolder = join(folder, journeys)
  if (!existsSync(journeysFolder)) {
    mkdirSync(journeysFolder, { recursive: true })
    done.push(`Made ${shown(journeysFolder)}/`)
  }

  // The folder ignores its own reports, token and test data, so nothing outside it changes.
  const ignore = join(folder, '.gitignore')
  const present = existsSync(ignore) ? readFileSync(ignore, 'utf8') : ''
  const missing = IGNORED.filter((line) => !present.split('\n').includes(line))
  if (missing.length) {
    writeFileSync(ignore, `${present}${present && !present.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`)
    done.push(`Git ignores ${missing.map((line) => `${FOLDER}/${line}`).join(', ')}`)
  }
  return done
}
