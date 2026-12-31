#!/usr/bin/env node
// Starts the Dejavu MCP server of the project the AI agent works in, for the Dejavu plugin.
//
// A plugin's MCP server starts in the plugin's own folder, so this finds the project first: Claude Code names it in
// CLAUDE_PROJECT_DIR, and other agents start from it, which PWD still shows. It runs the project's own Dejavu from
// node_modules, and never downloads one.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const candidates = [process.env.CLAUDE_PROJECT_DIR, process.env.PWD, process.cwd()]
  .filter(Boolean)
  .map((dir) => resolve(dir))
const project = candidates.find((dir) => dir !== pluginRoot) ?? process.cwd()

// Dejavu's name on npm. The plain name "dejavu" belongs to a different project, so a package runs only when its own
// package.json gives this name.
const PACKAGE = '@benedya/dejavu'

const nameOf = (folder) => {
  try {
    return JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).name
  } catch {
    return undefined
  }
}

/** The project's own Dejavu, in this folder or a parent's node_modules, and any package called plain "dejavu" on the way. */
function findDejavu(from) {
  let other
  for (let dir = from; ; dir = dirname(dir)) {
    const folder = join(dir, 'node_modules', ...PACKAGE.split('/'))
    if (nameOf(folder) === PACKAGE && existsSync(join(folder, 'bin', 'dejavu.js'))) {
      return { bin: join(folder, 'bin', 'dejavu.js') }
    }
    const plain = join(dir, 'node_modules', 'dejavu')
    other ??= existsSync(plain) ? plain : undefined
    if (dirname(dir) === dir) {
      return { other }
    }
  }
}

const { bin, other } = findDejavu(project)
if (!bin) {
  const setUp = 'Ask the AI agent to "set up Dejavu in this project", then restart the agent.'
  console.error(
    other
      ? `Dejavu is not installed in ${project}. ${other} is a different package, so it was not started: Dejavu is ${PACKAGE}. ${setUp}`
      : `Dejavu is not installed in ${project}. ${setUp}`,
  )
  process.exit(1)
}
const server = spawn(process.execPath, [bin, 'mcp', ...process.argv.slice(2)], { cwd: project, stdio: 'inherit' })
server.on('exit', (code, signal) => (signal ? process.kill(process.pid, signal) : process.exit(code ?? 0)))
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.kill(signal))
}
