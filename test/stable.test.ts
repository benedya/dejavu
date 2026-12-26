import { expect, test } from 'vitest'
import { unstableLocators } from '../src/stable.js'

test.each([
  { css: '#:r1:' },
  { css: '[id="radix-:r3:"]' },
  { css: '#headlessui-menu-button-4' },
  { css: '.css-1x2abc' },
  { css: 'button.Button_root__x7Kd2' },
  { css: 'main > div:nth-child(3) button' },
  { testId: 'row-6fa7d5ec-9694-4753-9b60-e916a9e90302' },
  { testId: 'order-123456' },
])('refuses %j', (target) => {
  expect(unstableLocators({ do: [{ click: { role: 'list', within: target } }] })).toHaveLength(1)
})

test.each([
  { css: 'header .cart-icon' },
  { css: 'input[name="email"]' },
  { css: '.card__title' },
  { testId: 'product-card' },
  { testId: 'step-2' },
  { testId: 'order-${captured.orderId}' },
  { text: 'Call 123456' },
])('accepts %j', (target) => {
  expect(unstableLocators([{ click: target }])).toEqual([])
})
