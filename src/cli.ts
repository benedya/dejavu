import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { Argument, Command, InvalidArgumentError } from 'commander'
import { authoringServer } from './authoring.js'
import { CONFIG_FILE, ENV_FILE, FOLDER } from './config.js'
import { InvalidJourney, loadConfig, loadJourney, missingEnv } from './load.js'
import { encodeOptions } from './playwright/options.js'
import { milliseconds } from './poll.js'
import { loadToken, startRemoteServer } from './remote.js'
import { builtins } from './servers/index.js'
import { init } from './setup.js'
import type { BuiltinName } from './types/builtin-name.js'
import type { Journey } from './types/journey.js'

/** How long --watch waits after each action, so that someone can follow it. */
const WATCH_DELAY = 2000

const SUFFIX = /\.journey\.(ya?ml|json)$/
const SKIPPED = new Set(['node_modules', '.git', 'dist', '.next'])

function findJourneys(paths: string[]): string[] {
  const walk = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
      const path = join(folder, entry.name)
      if (entry.isDirectory()) {
        return SKIPPED.has(entry.name) ? [] : walk(path)
      }
      return SUFFIX.test(entry.name) ? [path] : []
    })
  const files = paths.flatMap((path) => {
    if (!existsSync(path)) {
      fail(`${path} does not exist, here or in the journeys folder`)
    }
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
  if (files.length === 0) {
    fail('No *.journey.yaml files found')
  }
  return [...new Set(files.map((file) => resolve(file)))].sort()
}

/** Exit code 2 means the journeys could not run. 1 means that they ran and one failed. */
function fail(message: string): never {
  console.error(message)
  process.exit(2)
}

/** The app's config. A broken config stops every command, with the reason. */
function config() {
  try {
    return loadConfig()
  } catch (error) {
    fail(error instanceof InvalidJourney ? error.problems.join('\n') : (error as Error).message)
  }
}

/**
 * With no paths, the journeys folder from the config. A path that does not exist here is looked for in the dejavu
 * folder and in its journeys folder, by name too, so `open-channels` finds dejavu/journeys/open-channels.journey.yaml.
 */
function pathsOrJourneys(paths: string[]): string[] {
  if (!paths.length) {
    return [config().journeys]
  }
  return paths.map((path) => {
    if (existsSync(path)) {
      return path
    }
    const { root, journeys } = config()
    const tries = [root, journeys].flatMap((folder) =>
      ['', '.journey.yaml', '.journey.yml', '.journey.json'].map((suffix) => join(folder, path + suffix)),
    )
    return tries.find((file) => existsSync(file)) ?? path
  })
}

function loadAll(files: string[]): Journey[] {
  const problems: string[] = []
  const journeys = files.flatMap((file) => {
    try {
      return [loadJourney(relative(process.cwd(), file))]
    } catch (error) {
      if (!(error instanceof InvalidJourney)) {
        throw error
      }
      problems.push(...error.problems)
      return []
    }
  })
  if (problems.length) {
    fail(problems.join('\n'))
  }
  return journeys
}

const wholeNumber = (minimum: number) => (value: string) => {
  const number = Number(value)
  if (!Number.isInteger(number) || number < minimum) {
    throw new InvalidArgumentError(`Must be ${minimum} or more.`)
  }
  return number
}

const duration = (value: string) => {
  try {
    return milliseconds(value)
  } catch (error) {
    throw new InvalidArgumentError((error as Error).message)
  }
}

const program = new Command('dejavu')
  .description('End-to-end testing for the UI and the system state behind it')
  .version('0.1.0')

program
  .command('run')
  .description('replay journeys in a browser and check the system state')
  .argument('[paths...]', `journey names, files or folders, such as checkout. Default: journeys in ${CONFIG_FILE}`)
  .option('--headed', 'show the browser', false)
  .option('--delay <time>', 'with --headed: show the progress and each click, and wait after it, such as 2s', duration)
  .option(
    '--watch [seconds]',
    'to watch it: show the browser and wait after each action, 2 seconds unless given',
    false,
  )
  .option('--workers <n>', 'how many journeys to run at once', wholeNumber(1))
  .option('--retries <n>', 'how often to retry a failed journey', wholeNumber(0), 0)
  .option('--report-dir <path>', `where to write the reports. Default: reportDir in ${CONFIG_FILE}`)
  .option('--env-file <path>', 'load environment variables from a file')
  .action((given: string[], options) => {
    let paths = given
    // `--watch checkout` names a journey, while `--watch 5` and `--watch 1.5s` set the wait.
    let watch: number | undefined
    if (options.watch === true) {
      watch = WATCH_DELAY
    } else if (typeof options.watch === 'string') {
      if (/^\d+(\.\d+)?$/.test(options.watch)) {
        watch = Number(options.watch) * 1000
      } else if (/^\d+(ms|s|m)$/.test(options.watch)) {
        watch = duration(options.watch)
      } else {
        paths = [options.watch, ...paths]
        watch = WATCH_DELAY
      }
    }
    if (options.envFile) {
      if (!existsSync(options.envFile)) {
        fail(`${options.envFile} does not exist`)
      }
      process.loadEnvFile(options.envFile)
    }
    const headed = options.headed || watch !== undefined
    const delay = options.delay ?? watch ?? 0
    const files = findJourneys(pathsOrJourneys(paths))
    const { root, reportDir } = config()
    const missing = new Set(loadAll(files).flatMap((journey) => missingEnv(journey, process.env)))
    if (missing.size) {
      fail(`Set these environment variables first, or put them in ${ENV_FILE}: ${[...missing].join(', ')}`)
    }

    const child = spawn(
      process.execPath,
      [
        createRequire(import.meta.url).resolve('@playwright/test/cli'),
        'test',
        '--config',
        fileURLToPath(new URL('./playwright/config.js', import.meta.url)),
      ],
      {
        stdio: 'inherit',
        env: {
          ...process.env,
          ...encodeOptions({
            files,
            root,
            reportDir: options.reportDir ? resolve(options.reportDir) : reportDir,
            headed,
            delay,
            // Journeys that someone watches run one after the other.
            workers: options.workers ?? (delay ? 1 : undefined),
            retries: options.retries,
          }),
        },
      },
    )
    child.on('error', (error) => fail(error.message))
    child.on('exit', (code) => process.exit(code ?? 1))
  })

program
  .command('validate')
  .description('check journey files without running them')
  .argument('[paths...]', `journey names, files or folders, such as checkout. Default: journeys in ${CONFIG_FILE}`)
  .action((paths: string[]) => {
    const count = loadAll(findJourneys(pathsOrJourneys(paths))).length
    console.log(`${count} ${count === 1 ? 'journey is' : 'journeys are'} valid`)
  })

program
  .command('mcp')
  .description('start the authoring MCP server, for an agent that records journeys')
  .option('--headless', 'do not show the browser', false)
  .option('--http', 'serve over HTTP instead, for a Claude that clicks in its own browser', false)
  .option(
    '--port <n>',
    `with --http: port on this computer. Default: http.port in ${CONFIG_FILE}, or 3333`,
    wholeNumber(1),
  )
  .action(async (options: { headless: boolean; http: boolean; port?: number }) => {
    const settings = config()
    if (!options.http) {
      return serve(authoringServer({ headless: options.headless, config: settings }))
    }
    if (!settings.file) {
      fail(`--http needs ${CONFIG_FILE}. Run: npx dejavu init`)
    }
    if (settings.baseUrl === undefined) {
      fail(`--http needs baseUrl in ${CONFIG_FILE}`)
    }
    const missing = missingEnv(
      { name: '', baseUrl: settings.baseUrl, connectors: settings.connectors, steps: [] },
      process.env,
    )
    if (missing.length) {
      fail(`Set these environment variables first: ${missing.join(', ')}`)
    }
    const port = options.port ?? settings.http.port
    const { tokenFile } = settings.http
    const { close } = await startRemoteServer({ config: settings, port, token: loadToken(tokenFile) }).catch(
      (error: Error) => fail(error.message),
    )
    console.log(
      `Dejavu is listening on http://127.0.0.1:${port}/mcp\n` +
        `Journeys are saved in ${relative(process.cwd(), settings.journeys) || '.'}. Get the token with: npx dejavu token\nCtrl+C stops it.`,
    )
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      process.once(signal, () => void close().then(() => process.exit(0)))
    }
  })

program
  .command('init')
  .description(`add Dejavu to this app, all in a ${FOLDER}/ folder: the config, a journeys folder and git ignores`)
  .option('--base-url <url>', 'address of the app under test', '${env.APP_URL:-http://localhost:3000}')
  .option('--journeys <folder>', `folder for the journeys, inside ${FOLDER}/`, 'journeys')
  .action((options: { baseUrl: string; journeys: string }) => {
    for (const line of init(process.cwd(), options)) {
      console.log(line)
    }
    console.log(
      [
        '',
        `Next: add your connectors to ${CONFIG_FILE}, then record a journey with Claude Code:`,
        '  claude mcp add dejavu -- npx dejavu mcp',
        'and replay every journey with:',
        '  npx dejavu run',
      ].join('\n'),
    )
  })

program
  .command('browser')
  .description('download the browser that Dejavu runs, once per computer')
  .action(() => {
    const cli = createRequire(import.meta.url).resolve('@playwright/test/cli')
    const { status } = spawnSync(process.execPath, [cli, 'install', 'chromium'], { stdio: 'inherit' })
    process.exitCode = status ?? 1
  })

program
  .command('token')
  .description('copy the secret token of `dejavu mcp --http` to the clipboard, and make one the first time')
  .action(() => {
    const { tokenFile } = config().http
    const token = loadToken(tokenFile)
    const copied = process.platform === 'darwin' && spawnSync('pbcopy', { input: token }).status === 0
    console.log(copied ? 'The token is copied.' : `The token is in ${relative(process.cwd(), tokenFile)}.`)
  })

program
  .command('serve')
  .description('start a built-in connector as an MCP server on stdio')
  .addArgument(new Argument('<name>').choices(Object.keys(builtins)))
  .argument('<url>', 'base URL of the API')
  .action(async (name: BuiltinName, url: string) => {
    await serve(builtins[name](url))
  })

async function serve(server: ReturnType<typeof authoringServer>) {
  // The stdio transport does not notice that the client is gone, so watch for it here.
  process.stdin.on('end', () => void server.close().then(() => process.exit(0)))
  await server.connect(new StdioServerTransport())
}

await program.parseAsync()
