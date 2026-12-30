# Connectors

A connector is how Dejavu reaches one part of your system: the page, the API, the database, or anything else. Each one
is an MCP server, either built into Dejavu or one that you run.

List them by name in `dejavu/config.yaml`. Every journey can use them, and a journey can add its own or replace one with
the same name:

```yaml
connectors:
  browser: { builtin: playwright }                         # built in: the page
  api: { builtin: http, url: "${env.APP_URL}" }            # built in: the app's API
  db: { mcp: { url: "http://localhost:3100/mcp" } }        # an MCP server reached by URL
  jobs: { mcp: { command: npx, args: ["-y", "some-mcp-server@1.2.3"] } }   # an MCP server started as a program
```

An `mcp` connector can also take `headers` (with a URL) or `env` (with a command). A server started as a program gets
only the variables in its `env`. Pin its version.

A journey that acts on the page needs exactly one page connector. Backend checks call the other connectors' tools, and
refuse a tool that declares that it changes data. A server may not declare it, so give each one read-only access to a
test environment.

| Connector | What it does | Install |
| --- | --- | --- |
| [Playwright](playwright.md) | Opens pages, clicks, types and reads them. | Built in. Its browser: `npx dejavu browser`, once per computer |
| [http](http.md) | Calls your app's API. | Built in |
| [OctoQuery](octoquery.md) | Runs SQL on a test database. | Run it yourself, next to the database |
