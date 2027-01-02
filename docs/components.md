# Components

![The recording MCP server and the command line both use the runner. The runner reads the journeys from the app's dejavu folder, compares answers with the matcher, reports results, and uses the connectors that the app plugs in. Each connector reaches a different part of the application, such as the browser, the database, an API or an email server.](images/components.png)

| Part | What it does | Code |
| --- | --- | --- |
| Skills | Tell the AI agent how to [set up Dejavu](../skills/setup-dejavu/SKILL.md) and [record a journey](../skills/record-journey/SKILL.md) | `skills` |
| Recording MCP server | Gives the agent the tools that record, edit and save a journey (`dejavu mcp`) | `src/authoring.ts`, `src/remote.ts` |
| Command line | `dejavu run`, `init`, `validate` and the other [commands](../README.md#commands) | `src/cli.ts` |
| Runner | Reads the config and the journeys, checks them against the schema, and goes through every step: act, check the page, capture values, check the backend. It calls the connectors, and refuses a tool that says it can change data, except in `setup` and `teardown` | `src/load.ts`, `src/execute.ts`, `src/browser.ts`, `src/connectors.ts` |
| Matcher | Compares each answer with what the journey expects | `src/match.ts`, `src/response.ts` |
| HTTP connector | A small MCP server that calls your app's API. The only connector that Dejavu ships | `src/servers` |
| Results | The progress panel, the terminal output and the reports, with secrets hidden | `src/panel.ts`, `src/playwright`, `src/mask.ts` |

Connectors, usually MCP servers, are plugged in: an app names the ones it needs in `dejavu/config.yaml`. Dejavu does
not drive the browser or reach the backend itself. The page goes through
[Microsoft's Playwright MCP server](https://github.com/microsoft/playwright-mcp), and the backend through the servers
that the app names, such as [OctoQuery](https://github.com/benedya/octoquery) for the demo's database. Recording and
replaying use the same runner and the same connectors.
