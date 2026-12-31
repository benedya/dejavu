import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'
import { readOptions } from '#playwright/options'

const { reportDir, workers, retries } = readOptions()

export default defineConfig({
  testDir: fileURLToPath(new URL('.', import.meta.url)),
  testMatch: 'journeys.js',
  fullyParallel: true,
  workers,
  retries,
  outputDir: join(reportDir, 'artifacts'),
  reporter: [
    [fileURLToPath(new URL('./reporter.js', import.meta.url))],
    ['html', { outputFolder: join(reportDir, 'html'), open: 'never' }],
    ['junit', { outputFile: join(reportDir, 'junit.xml') }],
  ],
})
