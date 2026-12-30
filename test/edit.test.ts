import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { editedText, toYaml } from '../src/authoring.js'
import type { Step } from '../src/types/step.js'

const text = `name: Shop
# About the journey.
steps:
  - name: One
    do:
      - goto: /catalog   # the start

  # Above two.
  - name: Two
    description: A long description that was folded by hand,
      and must stay folded as it is.
    do:
      - click: { role: link, name: Cart }

  - name: Three
    do:
      - goto: /cart
teardown:
  - name: Clean up
    call: { connector: api, tool: get, args: { path: /reset } }
`

const original = (parse(text) as { steps: Step[] }).steps
const [one, two, three] = original as [Step, Step, Step]

describe('editedText', () => {
  it('leaves the file as it is when nothing changed', () => {
    expect(editedText(text, original, original)).toBe(text)
  })

  it('inserts a new step and keeps the others exactly', () => {
    const added: Step = { name: 'New', do: [{ click: { role: 'button', name: 'Add' } }] }
    const result = editedText(text, original, [one, added, two, three])
    expect(result).toContain(
      '      - goto: /catalog   # the start\n\n  - name: New\n    do:\n      - click: { role: button, name: Add }\n\n  # Above two.\n  - name: Two',
    )
    expect(result).toContain('folded by hand,\n      and must stay folded')
    expect(parse(result).steps.map((step: Step) => step.name)).toEqual(['One', 'New', 'Two', 'Three'])
    expect(
      result.endsWith(
        'teardown:\n  - name: Clean up\n    call: { connector: api, tool: get, args: { path: /reset } }\n',
      ),
    ).toBe(true)
  })

  it('removes a step with the comment above it', () => {
    const result = editedText(text, original, [one, three])
    expect(result).not.toContain('Above two')
    expect(result).toContain('# the start\n\n  - name: Three')
  })

  it('replaces a changed last step without adding a blank line before teardown', () => {
    const changed: Step = { name: 'Three', do: [{ goto: '/cart?x=1' }] }
    const result = editedText(text, original, [one, two, changed])
    expect(result).toContain('      - goto: /cart?x=1\nteardown:')
  })
})

describe('toYaml', () => {
  it('writes short maps of plain values on one line', () => {
    expect(toYaml({ click: { role: 'button', name: 'Save' }, args: { query: 'x'.repeat(100) } })).toBe(
      `click: { role: button, name: Save }\nargs:\n  query: ${'x'.repeat(100)}\n`,
    )
  })
})
