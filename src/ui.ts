import { describeRequest } from './response.js'
import type { Action } from './types/action.js'
import type { Target } from './types/target.js'
import type { ToolCall } from './types/tool-call.js'
import type { UiCheck } from './types/ui-check.js'

/** How the journey's actions and checks are described in reports and in the progress panel. */

export const ACTION_TIMEOUT = 10_000
export const NAVIGATION_TIMEOUT = 30_000
export const UI_CHECK_TIMEOUT = 5_000

function describeLocator({ role, name, label, testId, text, css }: Target): string | undefined {
  if (role) {
    return name ? `${role} "${name}"` : role
  }
  if (label) {
    return `field "${label}"`
  }
  if (testId) {
    return `[${testId}]`
  }
  return text ? `text "${text}"` : css
}

export function describeTarget(target: Target): string {
  const { hasText, nth, within } = target
  return `${describeLocator(target)}${hasText ? ` with "${hasText}"` : ''}${nth === undefined ? '' : ` #${nth}`}${within ? ` > ${describeTarget(within)}` : ''}`
}

export function describeAction(action: Action): string {
  if (action.goto !== undefined) {
    return `goto ${action.goto}`
  }
  if (action.click) {
    return `click ${describeTarget(action.click)}`
  }
  if (action.fill) {
    return `fill ${describeTarget(action.fill)}`
  }
  if (action.select) {
    return `select in ${describeTarget(action.select)}`
  }
  if (action.mcp) {
    return describeToolCall(action.mcp)
  }
  return `press ${action.press!.key}`
}

/** A tool call of a page connector, such as `browser: browser_click getByRole('link', { name: 'Cart' })`. */
export function describeToolCall({ connector, tool, args = {} }: ToolCall): string {
  const shown = ['target', 'url', 'text', 'textGone', 'accessibleName', 'function'].find((key) => key in args)
  return `${connector}: ${tool}${shown ? ` ${String(args[shown])}` : ''}`
}

export function describeUiCheck(check: UiCheck): string {
  if (check.url) {
    return 'page URL'
  }
  if (check.response) {
    return `response to ${describeRequest(check.response)}`
  }
  if (check.visible) {
    return `${describeTarget(check.visible)} is visible`
  }
  if (check.hidden) {
    return `${describeTarget(check.hidden)} is hidden`
  }
  if (check.text) {
    return `text of ${describeTarget(check.text)}`
  }
  if (check.mcp) {
    return describeToolCall(check.mcp)
  }
  return `count of ${describeTarget(check.count!)}`
}
