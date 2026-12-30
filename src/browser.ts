import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { crc32 } from 'node:zlib'
import type { Connectors } from './connectors.js'
import { mismatch } from './match.js'
import { milliseconds, poll } from './poll.js'
import { judgeResponse, LISTEN, matchingResponses, READ, STOP } from './response.js'
import type { Action } from './types/action.js'
import type { Capture } from './types/capture.js'
import type { Matcher } from './types/matcher.js'
import type { Mismatch } from './types/mismatch.js'
import type { SeenResponse } from './types/seen-response.js'
import type { Target } from './types/target.js'
import type { UiCheck } from './types/ui-check.js'
import { ACTION_TIMEOUT, describeTarget, describeUiCheck, UI_CHECK_TIMEOUT } from './ui.js'

const q = (text: string | number) => JSON.stringify(String(text))

/**
 * Writes a target as a Playwright locator, such as getByTestId("product-card").filter({ hasText: "Mug" }). Playwright MCP
 * takes this as the target of an action, and inside code it starts from `page`. Every value is quoted with JSON, so a
 * journey cannot add code of its own.
 */
export function locatorCode(target: Target, root = ''): string {
  const { role, name, label, testId, text, css, exact, hasText, nth, within } = target
  const from = root ? `${root}.` : ''
  const exactly = exact ? ', { exact: true }' : ''
  let code: string
  if (role) {
    const options = [name !== undefined && `name: ${q(name)}`, exact && 'exact: true'].filter(Boolean)
    code = `${from}getByRole(${q(role)}${options.length ? `, { ${options.join(', ')} }` : ''})`
  } else if (label) {
    code = `${from}getByLabel(${q(label)}${exactly})`
  } else if (testId) {
    code = `${from}getByTestId(${q(testId)})`
  } else if (text) {
    code = `${from}getByText(${q(text)}${exactly})`
  } else {
    code = `${from}locator(${q(css!)})`
  }
  if (hasText) {
    code += `.filter({ hasText: ${q(hasText)} })`
  }
  if (nth !== undefined) {
    code += `.nth(${Math.trunc(nth)})`
  }
  return within ? locatorCode(within, code) : code
}

/** The text of a tool's answer, or the whole answer as JSON when it has none. */
const textOf = (answer: unknown): string =>
  answer && typeof answer === 'object' && 'text' in answer
    ? String((answer as { text: unknown }).text)
    : JSON.stringify(answer)

/** Reads the value of a "### Result" section in a Playwright MCP answer. */
export function resultOf(answer: unknown): unknown {
  const text = textOf(answer)
  const found = /### Result\n([\s\S]*?)(?:\n### |$)/.exec(text)
  if (!found) {
    throw new Error(`Playwright MCP gave no result: ${text.slice(0, 200)}`)
  }
  try {
    return JSON.parse(found[1]!)
  } catch {
    return found[1]
  }
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()
const pick = ({ equals, contains, matches }: Matcher): Matcher =>
  Object.fromEntries(Object.entries({ equals, contains, matches }).filter(([, value]) => value !== undefined))

type Observation = { count: number } | { texts: string[] } | { url: string }

/** The code that reads what a check needs from the page. The comparison happens here, not in the browser. */
function observeCode(check: UiCheck): string {
  const target = check.visible ?? check.hidden ?? check.count ?? check.text
  if (!target) {
    return 'async (page) => ({ url: page.url() })'
  }
  const visible = `${locatorCode(target, 'page')}.filter({ visible: true })`
  if (check.text) {
    return `async (page) => ({ texts: await ${visible}.allInnerTexts() })`
  }
  return `async (page) => ({ count: await ${visible}.count() })`
}

function judge(check: UiCheck, seen: Observation): Omit<Mismatch, 'path'> | null {
  if ('count' in seen) {
    const { count } = seen
    if (check.visible) {
      return count > 0 ? null : { expected: 'visible', actual: 'not visible' }
    }
    if (check.hidden) {
      return count === 0 ? null : { expected: 'hidden', actual: `${count} visible` }
    }
    const { equals, min, max } = check.count!
    const wrong = [
      equals !== undefined && count !== equals && `equals ${equals}`,
      min !== undefined && count < min && `at least ${min}`,
      max !== undefined && count > max && `at most ${max}`,
    ].filter(Boolean)
    return wrong.length ? { expected: wrong.join(' and '), actual: count } : null
  }
  if ('texts' in seen) {
    if (seen.texts.length !== 1) {
      return { expected: 'one visible element', actual: `${seen.texts.length} visible` }
    }
    const actual = tidy(seen.texts[0]!)
    const expected = mismatch(actual, pick(check.text!))
    return expected === null ? null : { expected, actual }
  }
  const url = new URL(seen.url)
  const matcher = check.url!
  const pathOnly = typeof matcher.equals === 'string' && matcher.equals.startsWith('/')
  const expected =
    [
      matcher.equals !== undefined &&
        mismatch(pathOnly ? url.pathname + url.search : url.href, { equals: matcher.equals }),
      mismatch(url.href, pick({ ...matcher, equals: undefined })),
    ]
      .filter(Boolean)
      .join(' and ') || null
  return expected === null ? null : { expected, actual: url.href }
}

function captureCode(capture: Capture): string {
  if (capture.from === 'url') {
    return 'async (page) => page.url()'
  }
  const locator = locatorCode(capture.target!, 'page')
  const timeout = `{ timeout: ${UI_CHECK_TIMEOUT} }`
  if (capture.from === 'text') {
    return `async (page) => await ${locator}.innerText(${timeout})`
  }
  if (capture.from === 'value') {
    return `async (page) => await ${locator}.inputValue(${timeout})`
  }
  return `async (page) => await ${locator}.getAttribute(${q(capture.attribute!)}, ${timeout})`
}

/** A message from Playwright MCP without its "### Error" heading and the code it ran. */
export const errorLine = (error: Error) => {
  const line = error.message.split('\n').find((text) => text.trim() && !text.startsWith('#') && !text.startsWith('```'))
  return (line ?? error.message).replace(/^Error: /, '')
}

/** The browser of a journey run: every action, check and capture is a call to the page connector. */
/**
 * How the pointer marks an action: an outline around the element and a ring where it clicks. No caption, because it
 * would cover the page's top corner, and the progress panel already names the step.
 */
const POINTER_STYLE = {
  title: 'display: none',
  highlight: 'outline: 3px solid #e5484d; outline-offset: 2px; border-radius: 4px; background: rgba(229, 72, 77, 0.08)',
  point:
    'width: 28px; height: 28px; border: 3px solid #e5484d; border-radius: 50%; background: rgba(229, 72, 77, 0.25)',
}

export class Browser {
  /** How long the pointer shows each action, once it is turned on. It needs a page, so it waits for the first one. */
  private pointer?: { duration: number; shown: boolean }

  constructor(
    private readonly connectors: Connectors,
    readonly name: string,
  ) {}

  call(tool: string, args: Record<string, unknown> = {}): Promise<unknown> {
    return this.connectors.call({ connector: this.name, tool, args: args as never })
  }

  run(code: string): Promise<unknown> {
    return this.call('browser_run_code_unsafe', { code }).then(resultOf)
  }

  /**
   * Playwright MCP acts at once and fails when the element is not there yet. Nothing happened then, so this tries again
   * until the element appears, like Playwright does by itself.
   */
  async act(action: Action, baseUrl: string): Promise<void> {
    const started = Date.now()
    for (;;) {
      try {
        return await this.performAction(action, baseUrl)
      } catch (error) {
        const missing = /does not match any elements/.test((error as Error).message)
        if (!missing || Date.now() - started > ACTION_TIMEOUT) {
          throw new Error(errorLine(error as Error))
        }
        await sleep(100)
      }
    }
  }

  private async performAction(action: Action, baseUrl: string): Promise<void> {
    const about = (target: Target) => ({ element: describeTarget(target), target: locatorCode(target) })
    if (action.mcp) {
      await this.connectors.call(action.mcp)
    } else if (action.goto !== undefined) {
      await this.call('browser_navigate', { url: new URL(action.goto, baseUrl).href })
      await this.showPointer()
    } else if (action.click) {
      await this.call('browser_click', about(action.click))
    } else if (action.fill) {
      await this.call('browser_type', { ...about(action.fill), text: String(action.fill.value) })
    } else if (action.select) {
      await this.call('browser_select_option', { ...about(action.select), values: [String(action.select.value)] })
    } else if (action.press) {
      const { key, ...target } = action.press
      if (Object.keys(target).length) {
        await this.run(`async (page) => { await ${locatorCode(target, 'page')}.press(${q(key)}); return true }`)
      } else {
        await this.call('browser_press_key', { key })
      }
    }
  }

  /** Starts keeping the responses to the page's requests, for `response` checks. Each call starts an empty list. */
  async listen(): Promise<void> {
    await this.run(LISTEN)
  }

  async stopListening(): Promise<void> {
    await this.run(STOP).catch(() => {})
  }

  /** The responses kept since `listen`, or null when nothing listens. */
  async responses(): Promise<SeenResponse[] | null> {
    return (await this.run(READ)) as SeenResponse[] | null
  }

  /** Asks again every 100 ms until the page matches, or `within` (5 s by default) is over. */
  async check(check: UiCheck) {
    if (check.response) {
      const response = check.response
      const attempt = async (): Promise<Mismatch[]> => {
        try {
          return judgeResponse(response, await this.responses())
        } catch (error) {
          return [{ path: describeUiCheck(check), expected: 'a readable page', actual: errorLine(error as Error) }]
        }
      }
      const { value, ...rest } = await poll(
        attempt,
        (found) => !found.length,
        milliseconds(check.within, UI_CHECK_TIMEOUT),
        100,
      )
      // A failure shows the response it is about, the last one to this request, so that the cause can be seen.
      const last = value.length
        ? matchingResponses(response, (await this.responses().catch(() => null)) ?? []).at(-1)
        : undefined
      return { mismatches: value, ...(last && { response: last }), ...rest }
    }
    const attempt = async (): Promise<Omit<Mismatch, 'path'> | null> => {
      try {
        if (check.mcp) {
          await this.connectors.call(check.mcp)
          return null
        }
        return judge(check, (await this.run(observeCode(check))) as Observation)
      } catch (error) {
        // The page can navigate while it is being read. Try again, like for any other mismatch.
        return { expected: check.mcp ? 'the tool succeeds' : 'a readable page', actual: errorLine(error as Error) }
      }
    }
    const { value, ...rest } = await poll(
      attempt,
      (found) => found === null,
      milliseconds(check.within, UI_CHECK_TIMEOUT),
      100,
    )
    return { mismatches: value ? [{ path: describeUiCheck(check), ...value }] : [], ...rest }
  }

  /** Retries like a page check, because the value may only appear once the page has reacted to an action. */
  async capture(capture: Capture): Promise<string> {
    const once = async (): Promise<string> => {
      const value =
        capture.from === 'mcp'
          ? textOf(await this.connectors.call(capture.call!))
          : String((await this.run(captureCode(capture))) ?? '')
      const shown = capture.from === 'text' ? tidy(value) : value
      if (!shown) {
        throw new Error(`Nothing to capture from ${capture.target ? describeTarget(capture.target) : 'the page'}`)
      }
      if (!capture.regex) {
        return shown
      }
      const match = new RegExp(capture.regex).exec(shown)
      if (!match) {
        throw new Error(`"${shown.slice(0, 200)}" does not match ${capture.regex}`)
      }
      return match[1] ?? match[0]
    }
    const attempt = () =>
      once().then(
        (value) => ({ value }),
        (error: Error) => ({ error }),
      )
    const { value: outcome } = await poll(attempt, (found) => 'value' in found, UI_CHECK_TIMEOUT, 100)
    if ('error' in outcome) {
      throw new Error(errorLine(outcome.error))
    }
    return outcome.value
  }

  /** The URL, the test IDs and the accessibility tree, to choose a locator from while recording. */
  async look(): Promise<string> {
    const { url, testIds, tree } = (await this.run(
      `async (page) => ({
        url: page.url(),
        testIds: await page.locator('[data-testid]').evaluateAll((all) => all.map((element) => element.getAttribute('data-testid'))),
        tree: await page.locator('body').ariaSnapshot(),
      })`,
    )) as { url: string; testIds: string[]; tree: string }
    const counts = Map.groupBy(testIds, (id) => id)
    return [
      `URL: ${url}`,
      `Test IDs: ${[...counts].map(([id, all]) => `${id} (${all.length})`).join(', ') || 'none'}`,
      'Page:',
      tree,
    ].join('\n')
  }

  async screenshot(file: string): Promise<void> {
    await this.call('browser_take_screenshot', { filename: resolve(file), type: 'png' })
  }

  /**
   * Shows a mouse pointer that moves to each action, for someone who watches. Playwright MCP draws it only once a page
   * is open, so it is turned on after the first navigation.
   */
  showActions(delay: number): void {
    this.pointer = { duration: Math.min(delay, 1000), shown: false }
  }

  private async showPointer(): Promise<void> {
    if (!this.pointer || this.pointer.shown) {
      return
    }
    this.pointer.shown = true
    // Only for whoever watches, so never a reason to fail.
    await this.call('browser_video_show_actions', {
      duration: this.pointer.duration,
      cursor: 'pointer',
      style: POINTER_STYLE,
    }).catch(() => {})
  }

  async startTrace(): Promise<void> {
    await this.call('browser_start_tracing')
  }

  /** Stops the trace and packs it as a trace.zip, which `npx playwright show-trace` opens. */
  async stopTrace(zip: string): Promise<string | undefined> {
    const answer = await this.call('browser_stop_tracing')
    const text =
      answer && typeof answer === 'object' && 'text' in answer ? String((answer as { text: unknown }).text) : ''
    const trace = /\[Trace\]\(([^)]+\.trace)\)/.exec(text)?.[1]
    if (!trace) {
      return undefined
    }
    const file = resolve(trace)
    const base = file.slice(0, -'.trace'.length)
    const resources = join(file, '..', 'resources')
    const entries: [string, Buffer][] = [['trace.trace', readFileSync(file)]]
    for (const extra of ['network', 'stacks']) {
      if (existsSync(`${base}.${extra}`)) {
        entries.push([`trace.${extra}`, readFileSync(`${base}.${extra}`)])
      }
    }
    if (existsSync(resources)) {
      for (const name of readdirSync(resources)) {
        entries.push([`resources/${name}`, readFileSync(join(resources, name))])
      }
    }
    writeFileSync(zip, storedZip(entries))
    return zip
  }
}

/** A zip file without compression: enough for a trace, and no extra package. */
export function storedZip(entries: [string, Buffer][]): Buffer {
  const local: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, data] of entries) {
    const path = Buffer.from(name)
    const crc = crc32(data)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(20, 4)
    head.writeUInt32LE(crc, 14)
    head.writeUInt32LE(data.length, 18)
    head.writeUInt32LE(data.length, 22)
    head.writeUInt16LE(path.length, 26)
    local.push(head, path, data)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(20, 4)
    entry.writeUInt16LE(20, 6)
    entry.writeUInt32LE(crc, 16)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt32LE(data.length, 24)
    entry.writeUInt16LE(path.length, 28)
    entry.writeUInt32LE(offset, 42)
    central.push(entry, path)
    offset += head.length + path.length + data.length
  }
  const size = central.reduce((sum, part) => sum + part.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(size, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, ...central, end])
}
