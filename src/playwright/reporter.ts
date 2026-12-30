import { relative } from 'node:path'
import { styleText } from 'node:util'
import type { FullResult, Reporter, TestCase, TestError, TestResult } from '@playwright/test/reporter'
import { formatFailure } from '../execute.js'
import type { JourneyResult } from '../types/journey-result.js'
import { readOptions } from './options.js'

type Style = Parameters<typeof styleText>[0]
const paint = (style: Style, text: string) =>
  process.stdout.isTTY && !process.env.NO_COLOR ? styleText(style, text) : text
const indent = (text: string, by: string) => text.replace(/^/gm, by)
/** Short when the file is in this folder, absolute otherwise. */
const shorten = (path: string) => {
  const short = relative(process.cwd(), path)
  return short.startsWith('..') ? path : short
}
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`

const MARK = {
  passed: paint('green', '✓'),
  failed: paint('red', '✗'),
  'not run': paint('gray', '-'),
}

export default class JourneyReporter implements Reporter {
  private tests: TestCase[] = []

  onTestEnd(test: TestCase, result: TestResult) {
    this.tests.push(test)
    const passed = result.status === 'passed'
    const retry = result.retry ? ` (retry ${result.retry})` : ''
    console.log(
      `\n${passed ? MARK.passed : MARK.failed} ${paint('bold', test.title)}${retry} ${paint('gray', seconds(result.duration))}`,
    )

    const attachment = result.attachments.find(({ name }) => name === 'dejavu-result.json')
    if (!attachment?.body) {
      for (const error of result.errors) {
        console.log(indent(error.message ?? String(error.value), '    '))
      }
      return
    }
    const journey = JSON.parse(attachment.body.toString()) as JourneyResult
    for (const step of journey.steps) {
      const name = step.phase === 'steps' ? step.name : `${step.phase}: ${step.name}`
      console.log(`  ${MARK[step.status]} ${step.status === 'not run' ? paint('gray', `${name} (not run)`) : name}`)
      if (step.status !== 'failed') {
        continue
      }
      for (const failure of step.failures) {
        console.log(indent(formatFailure(failure), '      '))
      }
      if (step.description) {
        console.log(indent(paint('gray', step.description), '      '))
      }
    }
    const trace = result.attachments.find(({ name }) => name === 'trace')?.path
    if (trace) {
      console.log(paint('gray', `      trace:  npx playwright show-trace ${shorten(trace)}`))
    }
  }

  onError(error: TestError) {
    console.error(`\n${error.message ?? error.value}`)
  }

  onEnd(_: FullResult) {
    const outcomes = [...new Set(this.tests)].map((test) => test.outcome())
    const count = (outcome: string) => outcomes.filter((value) => value === outcome).length
    const summary = [
      `${count('expected') + count('flaky')} passed`,
      count('flaky') && `${count('flaky')} of them only after a retry`,
      count('unexpected') && `${count('unexpected')} failed`,
    ].filter(Boolean)
    console.log(`\n${summary.join(', ')}. Report: ${shorten(readOptions().reportDir)}/html/index.html`)
  }

  printsToStdio() {
    return true
  }
}
