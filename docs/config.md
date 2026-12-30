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
| `connectors` | none | The MCP servers every journey may use, by name. See [Connectors](connectors/README.md). |
| `http.port` | `3333` | Port of `dejavu mcp --http`, for the Claude in Chrome side panel. |
| `http.tokenFile` | `.token` | Where that server's secret token is kept. |

`${env.NAME}` and `${env.NAME:-fallback}` work in any value. They read the environment, then `dejavu/.env`.

## Connectors

The MCP servers every journey may use, by name. [Connectors](connectors/README.md) describes the forms and each
connector.

## Test data

Users, passwords and other test data go in `dejavu/.env`, as `NAME=value` lines, never in the config or a journey.
Journeys use them as `${env.NAME}`. Their values are shown as `***` in the terminal, reports, traces and everything an
AI agent (such as Claude or Codex) sees while recording. A variable set in the real environment, as in CI, wins over the
file.
