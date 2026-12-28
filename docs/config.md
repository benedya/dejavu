# dejavu/config.yaml

What every journey of an app shares. `npx dejavu init` creates it. Everything Dejavu keeps in an app lives in the
`dejavu/` folder next to it:

```
dejavu/
  config.yaml      this file
  journeys/        the journeys
  .env             test data such as passwords (git ignores it)
  report/          the last run's reports (git ignores it)
  .token           the side panel's token (git ignores it)
```

Commands find `dejavu/config.yaml` from the app's root or any folder below it. Paths in the file are from the `dejavu/`
folder. No field is required, and an unknown field is an error. Every command that reads the config checks it first;
`npx dejavu validate` checks it without running anything. The [JSON Schema](../schema/config.schema.json) gives editors
completion.

## Example

The demo shop's config:

```yaml
baseUrl: ${env.APP_URL:-http://localhost:3000}
journeys: journeys
connectors:
  browser: { builtin: playwright }
  db: { mcp: { url: "${env.OCTOQUERY_URL:-http://localhost:3100/mcp}" } }
  api: { builtin: http, url: "${env.APP_URL:-http://localhost:3000}" }
```

## Fields

| Field | Default | What it is |
| --- | --- | --- |
| `baseUrl` | none | Address of the app. A journey's `goto: /cart` opens it there. A journey can set its own. |
| `journeys` | `journeys` | Folder of the journeys. `run` reads it, recordings are saved in it, and `dejavu run checkout` finds `checkout.journey.yaml` there. |
| `reportDir` | `report` | Where `run` writes the HTML report, `junit.xml`, screenshots and traces. Each run replaces it. |
| `connectors` | none | The MCP servers every journey may use, by name. See below. |
| `http.port` | `3333` | Port of `dejavu mcp --http`, for the Claude in Chrome side panel. |
| `http.tokenFile` | `.token` | Where that server's secret token is kept. |

`${env.NAME}` and `${env.NAME:-fallback}` work in any value. They read the environment, then `dejavu/.env`.

## Connectors

A journey that acts on the page needs exactly one page connector. A journey can add a connector, or replace one by using
the same name. Each connector has one of four forms:

```yaml
connectors:
  # Microsoft's Playwright MCP, which ships with Dejavu: opens pages, clicks, types and reads the page
  browser: { builtin: playwright }

  # Dejavu's own HTTP connector: calls an API. See http-connector.md
  api: { builtin: http, url: "${env.APP_URL}" }

  # Any MCP server reached by URL, with optional headers
  db: { mcp: { url: "http://localhost:3100/mcp", headers: { Authorization: "Bearer ${env.DB_TOKEN}" } } }

  # Any MCP server started as a program. It gets only the variables in env. cwd defaults to where dejavu runs.
  jobs: { mcp: { command: npx, args: ["-y", "some-mcp-server@1.2.3"], env: { API_KEY: "${env.JOBS_KEY}" } } }
```

[http-connector.md](http-connector.md) describes the `http` connector's tools.

**`page: true`** on an `mcp` connector makes it the browser instead of the built-in one, for example Playwright MCP with
Firefox. It must offer Playwright MCP's tools (`browser_navigate`, `browser_click`, `browser_type`,
`browser_select_option`, `browser_press_key`, `browser_run_code_unsafe`). Name it `browser` so that it replaces the
built-in one. `--headed` has no effect on it: its own arguments decide whether the browser shows.

Backend checks refuse a tool that declares that it changes data. A server may not declare it, so give it read-only
credentials for a test environment.

## Test data

Users, passwords and other test data go in `dejavu/.env`, as `NAME=value` lines, never in the config or a journey.
Journeys use them as `${env.NAME}`. Their values are shown as `***` in the terminal, reports, traces and everything an
AI agent (such as Claude or Codex) sees while recording. A variable set in the real environment, as in CI, wins over the
file.
