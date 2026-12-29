import { expect, test } from 'vitest'
import { locatorCode, resultOf } from '../src/browser.js'

test('writes a target as a Playwright locator', () => {
  expect(locatorCode({ role: 'button', name: 'Add to cart', exact: true })).toBe(
    'getByRole("button", { name: "Add to cart", exact: true })',
  )
  expect(locatorCode({ testId: 'product-card', hasText: 'Mug', within: { role: 'button', name: 'Add' } }, 'page')).toBe(
    'page.getByTestId("product-card").filter({ hasText: "Mug" }).getByRole("button", { name: "Add" })',
  )
  expect(locatorCode({ label: 'Email', nth: -1 })).toBe('getByLabel("Email").nth(-1)')
  expect(locatorCode({ css: 'main > h1' })).toBe('locator("main > h1")')
})

test('quotes every value, so a journey cannot add code', () => {
  const code = locatorCode({ text: '") + process.exit() + ("' })
  expect(code).toBe('getByText("\\") + process.exit() + (\\"")')
})

test('reads the result of a Playwright MCP answer', () => {
  expect(resultOf({ text: '### Result\n{"count":2}\n### Ran Playwright code\n```js\n```' })).toEqual({ count: 2 })
  expect(resultOf({ text: '### Result\n"/catalog"' })).toBe('/catalog')
  expect(() => resultOf({ text: '### Page\n- Page URL: x' })).toThrow('gave no result')
})
