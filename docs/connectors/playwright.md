# The Playwright connector

Drives the page through Microsoft's Playwright MCP, which ships with Dejavu. It opens pages, clicks, types and reads
them, so `do`, `expect.ui` and `capture` all go through it.

**Install:** built in. Download its browser once per computer:

```bash
npx dejavu browser
```

```yaml
connectors:
  browser: { builtin: playwright }
```

The short forms in a journey, such as `click`, `text` and `count`, become Playwright locators. A page check retries
until it passes, for 5 seconds unless it has `within`. When a short form is not enough, call one of its tools directly:

```yaml
    do:
      - mcp: { connector: browser, tool: browser_hover, args: { target: "getByRole(\"link\", { name: \"Menu\" })" } }
```

## Another browser

To use another browser, such as Firefox, run Playwright MCP yourself and add `page: true`. Name it `browser`, so that it
replaces the built-in one:

```yaml
connectors:
  browser: { mcp: { command: npx, args: ["-y", "@playwright/mcp@0.0.88", "--browser", "firefox"] }, page: true }
```

It must offer Playwright MCP's tools (`browser_navigate`, `browser_click`, `browser_type`, `browser_select_option`,
`browser_press_key`, `browser_run_code_unsafe`). `--headed` has no effect on it: its own arguments decide whether the
browser shows.
