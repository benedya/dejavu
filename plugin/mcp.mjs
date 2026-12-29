#!/usr/bin/env node
// Starts the Dejavu MCP server of the project the AI agent works in, for the Dejavu plugin.
//
// A plugin's MCP server starts in the plugin's own folder, so this finds the project first: Claude Code names it in
// CLAUDE_PROJECT_DIR, and other agents start from it, which PWD still shows. It runs the project's own Dejavu from
// node_modules, and never downloads one: the npm package called "dejavu" is a different project.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const candidates = [process.env.CLAUDE_PROJECT_DIR, process.env.PWD, process.cwd()]
  .filter(Boolean)
  .map((dir) => resolve(dir))
const project = candidates.find((dir) => dir !== pluginRoot) ?? process.cwd()

/** The project's own dejavu command, in this folder or a parent's node_modules. */
function findDejavu(from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const bin = join(dir, 'node_modules', 'dejavu', 'bin', 'dejavu.js')
    if (existsSync(bin)) {
      return bin
    }
    if (dirname(dir) === dir) {
      return undefined
    }
  }
}

const bin = findDejavu(project)
if (!bin) {
  console.error(
    `Dejavu is not installed in ${project}. Ask the AI agent to "set up Dejavu in this project", then restart the agent.`,
  )
  process.exit(1)
}
const server = spawn(process.execPath, [bin, 'mcp', ...process.argv.slice(2)], { cwd: project, stdio: 'inherit' })
server.on('exit', (code, signal) => (signal ? process.kill(process.pid, signal) : process.exit(code ?? 0)))
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.kill(signal))
}
