import { chromium, type Page } from '@playwright/test'
import { PANEL_WIDTH } from './connectors.js'
import { planJourney } from './progress.js'
import type { Journey } from './types/journey.js'
import type { Kind } from './types/kind.js'
import type { Plan } from './types/plan.js'
import type { Report } from './types/report.js'
import type { Status } from './types/status.js'

const CLOSE_AFTER = 10 // seconds

const HTML = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Dejavu</title>
<style>
  :root { --text: #1f2328; --quiet: #59636e; --page: #fff; --raised: #f6f8fa; --line: #d1d9e0;
    --passed: #1a7f37; --failed: #cf222e; --running: #9a6700; --active: #0969da; --idle: #e9ecf0; --idle-text: #5f6872 }
  * { box-sizing: border-box; margin: 0 }
  body { display: flex; height: 100vh; overflow: hidden; background: var(--page); color: var(--text); font: 14px/1.5 system-ui, sans-serif }
  aside { display: flex; flex: 1; flex-direction: column; min-width: 0 }
  .minimized { flex-direction: column }
  .minimized aside, body:not(.minimized) > #mini { display: none }
  #mini { display: flex; flex: none; align-items: center; gap: 10px; width: 100%; padding: 9px 16px; border-width: 0 0 1px; border-radius: 0;
    background: var(--raised); box-shadow: inset 4px 0 var(--active); text-align: left }
  #mini.passed { box-shadow: inset 4px 0 var(--passed) } #mini.failed { box-shadow: inset 4px 0 var(--failed) }
  #mini-count { flex: none; font-weight: 600; font-variant-numeric: tabular-nums }
  #mini-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
  .paused #mini-state { color: var(--running); font-weight: 600 }
  header { padding: 14px 16px; background: var(--raised); border-bottom: 1px solid var(--line) }
  h1 { font-size: 16px; line-height: 1.35 }
  .name { flex: 1; font-weight: 600; overflow-wrap: anywhere }
  .quiet { color: var(--quiet) }
  #summary { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; margin-top: 8px; font-weight: 600; font-variant-numeric: tabular-nums }
  #bar { display: flex; height: 8px; margin-top: 6px; overflow: hidden; border-radius: 4px; background: var(--line) }
  #bar div { transition: width .3s }
  #bar .passed { background: var(--passed) } #bar .failed { background: var(--failed) }
  nav { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px }
  #minimize { margin-left: auto }
  #state { margin-top: 8px; min-height: 21px }
  .paused #state { color: var(--running); font-weight: 600 }
  button { padding: 5px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--page); color: inherit; font: inherit; cursor: pointer }
  button:hover:enabled { background: var(--line) }
  button:disabled { opacity: .5; cursor: default }
  [hidden] { display: none !important }
  ol { flex: 1; overflow-y: auto }
  ol, ul { padding: 0; list-style: none }
  .step { border-bottom: 1px solid var(--line) }
  .step > button { display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 10px 16px; border: 0; border-radius: 0; text-align: left }
  .step.running, .step.running > button { box-shadow: inset 4px 0 var(--active) }
  .step.running > button { background: #ddf4ff }
  /* Not started yet, or never reached: flat and grey, so that only the active step stands out. */
  .step.pending, .step.skipped { background: var(--idle); color: var(--idle-text) }
  .step.pending > button:not(:hover), .step.skipped > button:not(:hover) { background: none }
  .step.pending .name, .step.skipped .name { font-weight: 400 }
  .step.pending .time::before { content: 'Queued' }
  .step.skipped .time::before { content: 'Not run' }
  .step.pending .time::before, .step.skipped .time::before { padding: 1px 8px; border: 1px solid #c4cad1; border-radius: 10px; color: var(--idle-text); font-size: 12px }
  .step > button::after { content: ''; flex: none; width: 7px; height: 7px; margin: 5px 3px 0; border: solid var(--quiet); border-width: 0 2px 2px 0; transform: rotate(45deg) }
  .step > button[aria-expanded=true]::after { margin-top: 9px; transform: rotate(-135deg) }
  .step ul { padding: 0 16px 10px 32px }
  .step > button[aria-expanded=false] + ul { display: none }
  .item { display: grid; grid-template-columns: 18px 96px 1fr; gap: 8px; padding: 3px 0 }
  .item > span, .item > div { min-width: 0; overflow-wrap: anywhere }
  .fields { display: grid; grid-column: 2 / -1; grid-template-columns: fit-content(50%) 1fr; margin-bottom: 4px; font-size: 13px }
  .fields > * { min-width: 0; padding: 2px 12px 2px 0; border-top: 1px solid var(--line) }
  .fields > :nth-child(even) { font-weight: 600 }
  .kind { white-space: nowrap; color: var(--quiet); font-size: 12px; line-height: 21px }
  .pending, .skipped { color: var(--quiet) }
  .item.running { font-weight: 600 }
  .item.next { margin: 0 -8px; padding: 3px 8px; border-radius: 6px; background: #fff8c5; color: var(--text) }
  .icon { flex: none; width: 18px; height: 21px; font-weight: 700; text-align: center }
  .icon::before { content: ''; display: block; width: 12px; height: 12px; margin: 5px 3px; border: 1.5px dashed #818b98; border-radius: 50% }
  .skipped > .icon::before, .skipped > button > .icon::before { all: unset; content: '–' }
  .passed > .icon::before, .passed > button > .icon::before { all: unset; content: '✓'; color: var(--passed) }
  .failed > .icon::before, .failed > button > .icon::before { all: unset; content: '✗'; color: var(--failed) }
  .running > .icon::before, .running > button > .icon::before { content: ''; display: block; width: 14px; height: 14px; margin: 4px 2px;
    border: 2px solid var(--line); border-top-color: var(--running); border-radius: 50%; animation: turn .8s linear infinite }
  .paused .icon::before { animation-play-state: paused !important }
  @keyframes turn { to { transform: rotate(1turn) } }
  pre { grid-column: 1 / -1; padding: 8px 10px; border-left: 3px solid var(--failed); background: var(--raised);
    font: 12px/1.5 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere }
</style>
<body>
<button id="mini" title="Show the whole journey">
  <span class="icon"></span><span id="mini-count"></span><span id="mini-name"></span><span id="mini-state" class="quiet"></span>
</button>
<aside>
  <header>
    <h1></h1>
    <div id="summary"><span id="steps"></span><span id="checks"></span></div>
    <div id="bar"><div class="passed"></div><div class="failed"></div></div>
    <nav>
      <button id="pause">Pause</button>
      <button id="next" hidden></button>
      <button id="keep" hidden>Keep open</button>
      <button id="minimize">Minimize</button>
    </nav>
    <p id="state" class="quiet" role="status"></p>
  </header>
  <ol></ol>
</aside>`

/** Runs inside the panel's page. */
function setUp({
  plan,
  kinds,
  closeAfter,
}: {
  plan: Plan
  kinds: Record<Kind, { label: string; hint: string }>
  closeAfter: number
}) {
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
  const make = (parent: Element, tag: string, className = '', text = '') => {
    const element = document.createElement(tag)
    element.className = className
    element.textContent = text
    parent.append(element)
    return element
  }
  const { body } = document
  const started = new Map<string, number>()

  find('h1').textContent = plan.name
  if (plan.description) {
    find('h1').title = plan.description
  }
  for (const step of plan.steps) {
    const row = make(find('ol'), 'li', 'step pending')
    row.id = step.id
    if (step.description) {
      row.title = step.description
    }
    const head = make(row, 'button')
    make(head, 'span', 'icon')
    make(head, 'span', 'name', step.name)
    make(head, 'span', 'quiet time')
    const list = make(row, 'ul')
    for (const item of step.items) {
      const line = make(list, 'li', 'item pending')
      line.id = item.id
      line.dataset.kind = item.kind
      make(line, 'span', 'icon')
      make(line, 'span', 'kind', kinds[item.kind].label).title = kinds[item.kind].hint
      make(line, 'span', 'what', item.text)
      if (item.fields) {
        const fields = make(line, 'div', 'fields')
        for (const part of item.fields.flat()) {
          make(fields, 'span', '', part)
        }
      }
    }
  }

  // The active step and a failed one are open. A step that the person opened or closed stays as they left it.
  const chosen = new Map<Element, boolean>()
  let active: Element | null = document.querySelector('.step')
  const isOpen = (step: Element) => chosen.get(step) ?? (step === active || step.classList.contains('failed'))
  const arrange = () => {
    for (const step of document.querySelectorAll('.step')) {
      step.querySelector('button')!.setAttribute('aria-expanded', String(isOpen(step)))
    }
  }
  const onPress = (button: HTMLElement, run: () => void) => {
    // A press does not take the keyboard focus, so the window does not jump to the front for nothing.
    button.onmousedown = (event) => event.preventDefault()
    button.onclick = run
  }
  for (const step of document.querySelectorAll('.step')) {
    onPress(step.querySelector('button')!, () => {
      chosen.set(step, !isOpen(step))
      arrange()
    })
  }
  arrange()

  let minimized = false
  const fit = () => body.classList.toggle('minimized', minimized)

  const count = (selector: string) => document.querySelectorAll(selector).length
  const summarize = () => {
    const passed = count('.step.passed')
    const failed = count('.step.failed')
    const left = plan.steps.length - passed - failed
    find('#steps').textContent =
      `${passed + failed} of ${plan.steps.length} steps done` +
      (left ? `, ${left} ${body.classList.contains('ended') ? 'not run' : 'left'}` : '')
    find('#checks').textContent = `${count('.item.passed')} passed, ${count('.item.failed')} failed`
    const total = count('.item') || 1
    find('#bar .passed').style.width = `${(100 * count('.item.passed')) / total}%`
    find('#bar .failed').style.width = `${(100 * count('.item.failed')) / total}%`

    const shown = document.querySelector('.step.failed') ?? active ?? document.querySelector('.step:last-child')
    const index = plan.steps.findIndex(({ id }) => id === shown?.id)
    find('#mini').className =
      ['failed', 'running', 'passed'].find((status) => shown?.classList.contains(status)) ?? 'pending'
    find('#mini-count').textContent = `Step ${index + 1} of ${plan.steps.length}`
    find('#mini-name').textContent = plan.steps[index]?.name ?? ''
  }
  const setState = (text: string) => {
    find('#state').textContent = text
    find('#mini-state').textContent = text
  }
  const skip = (inside: ParentNode) => {
    for (const element of inside.querySelectorAll('.pending')) {
      element.classList.replace('pending', 'skipped')
    }
  }
  summarize()

  let paused = false
  let stepping = false
  let waiting: { item: HTMLElement | null; start: () => void } | undefined
  const go = () => {
    waiting?.item?.classList.remove('next')
    waiting?.start()
    waiting = undefined
  }
  const nextLabel = (kind = '') => {
    if (['do', 'call'].includes(kind)) {
      return 'Run next action'
    }
    return ['ui', 'backend'].includes(kind) ? 'Run next check' : 'Run next item'
  }
  const stateText = () => {
    if (!paused) {
      return 'Running'
    }
    return waiting ? 'Paused. You can look around in the browser.' : 'Pausing after this…'
  }
  const tell = () => {
    body.classList.toggle('paused', paused)
    find('#pause').textContent = paused ? 'Play' : 'Pause'
    // Stays in place, but disabled, while the one item that it started is running.
    const next = find<HTMLButtonElement>('#next')
    next.hidden = !paused || !(waiting || stepping)
    next.disabled = !waiting
    if (waiting) {
      next.textContent = nextLabel(waiting.item?.dataset.kind)
      next.title = `Runs only this, then pauses again: ${waiting.item?.querySelector('.what')?.textContent ?? ''}`
    }
    setState(stateText())
  }
  tell()
  onPress(find('#pause'), () => {
    paused = !paused
    stepping = false
    if (!paused) {
      go()
    }
    tell()
  })
  onPress(find('#next'), () => {
    stepping = true
    go()
    tell()
  })

  onPress(find('#minimize'), () => {
    minimized = true
    fit()
  })
  onPress(find('#mini'), () => {
    minimized = false
    fit()
    const step = document.querySelector('.step.failed') ?? active
    if (!step) {
      return
    }
    if (!chosen.get(step)) {
      chosen.delete(step)
    }
    arrange()
    step.scrollIntoView({ block: 'nearest' })
  })

  return {
    /** Resolves when the next action or check may start. */
    async gate(id: string) {
      if (paused) {
        await new Promise<void>((resolve) => {
          const item = document.getElementById(id)
          item?.classList.add('next')
          waiting = { item, start: resolve }
          tell()
        })
      }
    },
    update(id: string, status: Status, reason?: string) {
      const element = document.getElementById(id)
      if (!element) {
        return
      }
      const isStep = element.classList.contains('step')
      element.classList.remove('pending', 'running')
      element.classList.add(status)
      if (status === 'running') {
        started.set(id, performance.now())
        if (isStep) {
          active = element
          if (!chosen.get(element)) {
            chosen.delete(element) // Closed before it started, so open it now.
          }
          arrange()
        }
        element.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      } else if (isStep) {
        const seconds = (performance.now() - (started.get(id) ?? performance.now())) / 1000
        element.querySelector('.time')!.textContent = `${seconds.toFixed(1)}s`
        skip(element)
        arrange()
      }
      if (reason) {
        make(element, 'pre', '', reason).scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      }
      summarize()
    },
    /** Resolves when the window may close. */
    finish(status: 'passed' | 'failed') {
      skip(document)
      paused = false
      tell()
      body.classList.add('ended')
      active = null
      arrange()
      document.querySelector('.step.failed')?.scrollIntoView({ block: 'nearest' })
      for (const id of ['#pause', '#next']) {
        find(id).hidden = true
      }
      find('#keep').hidden = false
      summarize()
      const result = status === 'passed' ? 'Journey passed.' : 'Journey failed.'
      document.title = result
      return new Promise<void>((resolve) => {
        let left = closeAfter
        const tell = () => setState(`${result} Closing in ${left}s`)
        tell()
        const timer = setInterval(() => (--left > 0 ? tell() : resolve()), 1000)
        onPress(find('#keep'), () => {
          clearInterval(timer)
          find('#keep').hidden = true
          setState(`${result} Close this window when you are done.`)
        })
      })
    },
  }
}

/** Each item is labelled with its key in the journey file, so that its lines are easy to find there. */
const KINDS: Record<Kind, { label: string; hint: string }> = {
  connect: { label: 'connectors', hint: 'Servers that the journey uses' },
  call: { label: 'call', hint: 'A tool that prepares or cleans up data' },
  do: { label: 'do', hint: 'An action on the page' },
  ui: { label: 'expect.ui', hint: 'A check on the page' },
  capture: { label: 'capture', hint: 'A value read from the page' },
  backend: { label: 'expect.backend', hint: 'A check on the system behind the page' },
}

export interface Panel {
  hooks: { report: Report; gate: (id: string) => Promise<void> }
  /** Shows the result, and resolves once the window is closed. */
  finish: (status: 'passed' | 'failed') => Promise<void>
}

/** A narrow window at the left of the screen. The page connector puts the browser right next to it. */
async function placeWindow(page: Page): Promise<void> {
  const bounds = await page.evaluate((width) => {
    const { availHeight: height } = window.screen
    const { availLeft: left = 0, availTop: top = 0 } = window.screen as Screen & {
      availLeft?: number
      availTop?: number
    }
    return { left, top, width, height: Math.min(height, 1100) }
  }, PANEL_WIDTH)
  const session = await page.context().newCDPSession(page)
  const { windowId } = await session.send('Browser.getWindowForTarget')
  await session.send('Browser.setWindowBounds', { windowId, bounds })
  await session.detach()
}

/** Opens the progress in a window of its own. It only shows the run: the journey never looks at it. */
export async function openPanel(journey: Journey): Promise<Panel> {
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({ viewport: null })
  await page.setContent(HTML)
  await placeWindow(page).catch(() => {})
  const view = await page.evaluateHandle(setUp, { plan: planJourney(journey), kinds: KINDS, closeAfter: CLOSE_AFTER })

  // The panel only informs. When it cannot be reached, the journey goes on.
  let last: Promise<unknown> = Promise.resolve()
  return {
    hooks: {
      report: (id, status, reason) => {
        last = last
          .then(() =>
            view.evaluate((view, [id, status, reason]) => view.update(id, status, reason), [
              id,
              status,
              reason,
            ] as const),
          )
          .catch(() => {})
      },
      gate: async (id) => {
        await last
        await view.evaluate((view, id) => view.gate(id), id).catch(() => {})
      },
    },
    finish: async (status) => {
      await last
      await view.evaluate((view, status) => view.finish(status), status).catch(() => {})
      await browser.close()
    },
  }
}
