import { dirname, relative } from 'node:path'
import { test } from '@playwright/test'
import { formatFailure, runJourney, timeBudget } from '../execute.js'
import { loadConfig, loadJourney } from '../load.js'
import { secretsFor } from '../mask.js'
import { openPanel } from '../panel.js'
import { readOptions } from './options.js'

const { files, root, headed, delay } = readOptions()

for (const file of files) {
  const journey = loadJourney(file)
  test.describe(relative(root, file), () => {
    // No browser fixture: the journey's page connector, Playwright MCP, drives the browser.
    test(journey.name, async ({}, testInfo) => {
      // Someone who watches may pause it, or keep the window open as long as they like.
      test.setTimeout(delay ? 0 : timeBudget(journey))
      const panel = headed && delay ? await openPanel(journey) : null
      const result = await runJourney(journey, (name, run) => test.step(name, run), {
        delay,
        headed,
        outputDir: testInfo.outputDir,
        secrets: secretsFor(journey, loadConfig(dirname(file)).envKeys),
        ...panel?.hooks,
      })
      for (const { name, path, contentType } of result.files ?? []) {
        await testInfo.attach(name, { path, contentType })
      }
      await testInfo.attach('dejavu-result.json', {
        body: JSON.stringify({ file: relative(root, file), ...result }, null, 2),
        contentType: 'application/json',
      })
      await panel?.finish(result.status)
      if (result.status === 'passed') {
        return
      }

      const failed = result.steps.filter((step) => step.status === 'failed')
      const error = new Error(
        failed.map((step) => [step.name, ...step.failures.map(formatFailure)].join('\n')).join('\n\n'),
      )
      error.stack = error.message // A stack trace would point into the runner, not at the journey.
      throw error
    })
  })
}
