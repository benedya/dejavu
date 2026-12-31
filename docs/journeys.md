# Journey files

A journey is one user flow, in `dejavu/journeys/<name>.journey.yaml`. Each step acts on the page, then checks the page
and the system behind it. An AI agent (such as Claude or Codex) writes journeys while you record them together, and you
can edit them by hand. Check them with `npx dejavu validate` and run them with `npx dejavu run <name>`. The
[JSON Schema](../schema/journey.schema.json) gives editors completion.

A journey file can run code on your computer: its connectors start programs, and an `mcp` action can run scripts in the
browser. Treat it like a test file, and replay only journeys you trust.

## Example

Cut down from the demo shop's guest checkout:

```yaml
name: Guest buys a mug
description: A guest can buy something, and the order really exists.

vars:
  email: guest+${run.id}@test.local

steps:
  - name: Add the mug to the cart
    do:
      - goto: /catalog
      - click: { testId: product-card, hasText: Enamel mug, within: { role: button, name: Add to cart } }
    expect:
      ui:
        - text: { testId: cart-count, equals: "1" }

  - name: Check out
    do:
      - click: { role: link, name: Cart }
      - click: { role: button, name: Checkout }
      - fill: { label: Email, value: "${vars.email}" }
      - fill: { label: Card number, value: 4242 4242 4242 4242 }
      - press: { key: Enter }
    expect:
      ui:
        - url: { matches: "/orders/\\d+$" }
    capture:
      orderId: { from: url, regex: "/orders/(\\d+)$" }

  - name: The order is stored and confirmed
    description: A background job confirms the order a few seconds after it is placed.
    expect:
      backend:
        - connector: db
          tool: sql_shop
          args:
            query: select customer_email, status, total_cents from orders where id = '${captured.orderId}'
          expect:
            rows[0].customer_email: ${vars.email}
            rows[0].status: confirmed
            rows[0].total_cents: { gt: 0 }
          within: 10s
```

## Top level

| Field | Required | What it is |
| --- | --- | --- |
| `name` | yes | Name shown in the terminal and the reports. |
| `steps` | yes | The flow, one or more steps. |
| `description` | no | What the journey proves, and any background. |
| `baseUrl` | no | The app's address. Default: `baseUrl` in `dejavu/config.yaml`. |
| `connectors` | no | Extra connectors for this journey, in the config's forms. The same name replaces the config's. |
| `vars` | no | Values made once per run, used as `${vars.name}`, such as `email: guest+${run.id}@test.local`. |
| `setup` | no | Steps before the flow. They may also `call` tools that change data, such as adding a test product. |
| `teardown` | no | Steps after the flow, which run even when a step failed. Like `setup`, they may `call` tools. |

## A step

Only `name` is required. The parts run in this order: `call`, `do`, `expect.ui`, `capture`, `expect.backend`. So a backend check can use a value captured in the same step.

- **`name`**: the step's line in the terminal, the report and the progress panel.
- **`description`**: what the step proves, and anything that helps explain a failure. Printed under the step when it
  fails, and shown when you point at the step in the progress panel.
- **`call`** (only in `setup` and `teardown`): tools to call first, each `{ connector, tool, args }`.

### do: actions

Each item has exactly one action:

| Action | Example |
| --- | --- |
| `goto` | `goto: /catalog` opens a path, or a full URL |
| `click` | `click: { role: button, name: Add to cart }` |
| `fill` | `fill: { label: Email, value: "${vars.email}" }` |
| `select` | `select: { label: Country, value: Ukraine }` picks an option by value or label |
| `press` | `press: { key: Enter }`, or on an element: `press: { label: Search, key: Enter }` |
| `mcp` | `mcp: { connector: browser, tool: browser_hover, args: { ... } }` for anything else |

### Targets

A target finds an element by exactly one of `role` (with `name`, the preferred form), `label`, `testId`, `text` or
`css` (a last resort). Narrow it down with:

- `exact: true`: match `name`, `label` or `text` exactly, not as a part.
- `hasText`: keep only matches that contain this text, such as one product card out of many.
- `nth`: which match, 0 for the first and -1 for the last.
- `within`: a target inside the element, such as the button inside a card.

### expect.ui: page checks

Each check retries until it passes, for 5 seconds unless it has `within`, such as `within: 10s`. Each has exactly one of:

| Check | Passes when |
| --- | --- |
| `visible: <target>` | at least one match is visible |
| `hidden: <target>` | no match is visible |
| `text: <target>` with `equals`, `contains` or `matches` | the one matched element's text fits |
| `count: <target>` with `equals`, `min` or `max` | the number of visible matches fits |
| `url` with `equals`, `contains` or `matches` | the current URL fits. `equals: /cart` compares the path |
| `response` with `url`, and optional `method`, `status` and `body` | a response to a request the page made in this step fits |
| `mcp: { connector, tool, args }` | that page connector tool succeeds |

A `response` check watches the requests the page itself makes, such as the POST that a click sends. Dejavu starts
watching before the step's actions, through Playwright, without changing the page, and stops at the end of the step:

```yaml
    do:
      - click: { role: button, name: Place order }
    expect:
      ui:
        - response: { method: POST, url: /api/checkout, status: 201, body: { orderId: { exists: true } } }
```

`url` as a path compares the path only, without the query; `{ equals | contains | matches }` works like the `url` check.
`status` and each path in `body` take the same matchers as a backend check. It passes when any matching response fits, and
a failure shows only the fields it checks. It sees the page's fetch, XHR and page loads in the same tab, not WebSockets
or requests your server makes to other services.

### expect.backend: backend checks

A call to any connector, such as the database or the API, and what its answer must hold:

```yaml
- connector: db
  tool: sql_shop
  args: { query: "select status, created_at from orders where id = '${captured.orderId}'" }
  expect:
    rows[0].status: confirmed          # a bare value means equals
    rows.length: { gt: 0 }
  within: 10s                          # keep retrying until it passes. Without it: check once
  capture: { orderDate: "rows[0].created_at" }   # keep a value for later steps
```

`expect` is required: a path in the answer, and its value or a matcher:

| Matcher | Passes when |
| --- | --- |
| `equals` | the same value. `12` and `"12"` count as equal |
| `contains` | text contains it, or a list has it |
| `matches` | the text fits a regular expression |
| `count` | a list has this many items |
| `exists: true` / `absent: true` | the value is there and not null / is missing or null |
| `gt` / `lt` | greater / less than |

Inside a `query` or `sql` argument, a captured value or var may hold only letters, digits and `@ . _ + : -`, and no `--`.
Anything else could change the query, so the check fails and says so. Capture just the part you need, for example with
`regex`.

### capture: values from the page

Keeps a value for later steps, as `${captured.name}`:

```yaml
capture:
  orderId: { from: url, regex: "/orders/(\\d+)$" }
  cartId: { from: attribute, target: { testId: cart-count }, attribute: data-cart-id }
```

`from` is required: `url`, `text`, `value` (of a field), `attribute` (with `attribute`), or `mcp` (with a `call`).
`target` says which element, and `regex` keeps its first group.
[How to capture a value](how-to/capture.md) explains when a capture runs and how long its value lives.

## Variables

Work in any text value:

| Variable | Value |
| --- | --- |
| `${env.NAME}` | from the environment or `dejavu/.env`, shown as `***` everywhere |
| `${env.NAME:-fallback}` | the same, with a fallback when it is not set |
| `${run.id}` | unique for each run |
| `${vars.name}` | from `vars` |
| `${captured.name}` | from a `capture` |

Write `$${` for a literal `${`. A value that changes on every run is never typed as a literal: capture it or use a
variable.

## Editing

Edit a journey file by hand, then check it with `npx dejavu validate` and `npx dejavu run <name>`. Or ask an AI agent
with the Dejavu MCP server to edit it, such as "edit the checkout journey": it opens the journey in Dejavu's browser,
replays it up to the step to change, and saves to the same file only if the steps after the change still pass. Steps
that weren't changed keep their text and comments.
