import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const launcher = join(import.meta.dirname, '..', 'plugin', 'mcp.mjs')
let root: string

/** A package whose dejavu command only leaves a file behind, to show that it ran. */
function fakePackage(folder: string, name: string) {
  mkdirSync(join(folder, 'bin'), { recursive: true })
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name }))
  writeFileSync(
    join(folder, 'bin', 'dejavu.js'),
    `require('node:fs').writeFileSync(${JSON.stringify(join(root, `ran-${name.replace('/', '-')}`))}, '')`,
  )
}

function launch(project: string) {
  return spawnSync(process.execPath, [launcher], {
    env: { ...process.env, CLAUDE_PROJECT_DIR: project },
    encoding: 'utf8',
  })
}

afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('the plugin launcher', () => {
  it('does not run a package called plain "dejavu", in the project or a parent folder', () => {
    root = mkdtempSync(join(tmpdir(), 'dejavu-plugin-'))
    const project = join(root, 'apps', 'web')
    fakePackage(join(project, 'node_modules', 'dejavu'), 'dejavu')
    fakePackage(join(root, 'node_modules', 'dejavu'), 'dejavu')

    const { status, stderr } = launch(project)

    expect(status).toBe(1)
    expect(stderr).toContain('is a different package')
    expect(existsSync(join(root, 'ran-dejavu'))).toBe(false)
  })

  it('does not run a package in the Dejavu folder that gives another name', () => {
    root = mkdtempSync(join(tmpdir(), 'dejavu-plugin-'))
    fakePackage(join(root, 'node_modules', '@benedya', 'dejavu'), 'something-else')

    expect(launch(root).status).toBe(1)
    expect(existsSync(join(root, 'ran-something-else'))).toBe(false)
  })

  it('runs Dejavu from a parent folder', () => {
    root = mkdtempSync(join(tmpdir(), 'dejavu-plugin-'))
    const project = join(root, 'apps', 'web')
    mkdirSync(project, { recursive: true })
    fakePackage(join(root, 'node_modules', '@benedya', 'dejavu'), '@benedya/dejavu')

    expect(launch(project).status).toBe(0)
    expect(existsSync(join(root, 'ran-@benedya-dejavu'))).toBe(true)
  })
})
