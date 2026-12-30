# Dejavu

A testing framework (a QA agent) for the UI and the system state behind it (the backend).

## The idea

Tell your AI agent what to click and what you expect on the frontend and the backend. Dejavu turns it into a
deterministic flow that you can replay later without AI.

![An AI agent records once and saves journey files. Dejavu replays them without AI: it acts on and checks the UI, and checks the backend.](docs/images/how-it-works.png)

- **Record once, with AI.** The agent tries each step and check as you go, and saves the flow as a journey file.
- **Replay any time, without AI.** Run the file in the console, or in a visible browser to watch it. The same rules
  decide pass or fail every time.
- **Extend it with MCP.** Plug in any part of your system you want to check, such as a database or an API, through its
  MCP server.

For a closer look at the parts of the framework and how they work together, see [Components](docs/components.md).

## Requirements

- **Node 22 or newer**, with npm, and **git** to fetch Dejavu from GitHub.
- **Your app running** where Dejavu can reach it, for example on `http://localhost:5173`.
- **An AI agent** such as Claude Code or Codex, only to set up and record. Replaying needs no AI.
- **Chromium for Playwright**, which `npx dejavu browser` downloads once per computer. The setup skill does it for you.
- **Optional:** an MCP server for each backend part you want to check, such as a database.

## Installation

### Using an AI agent

1. Install the Dejavu plugin. It holds the two skills, `setup-dejavu` and `record-journey`, and the Dejavu MCP server,
   the small program that gives the agent its recording tools.

   | AI agent | Install |
   | --- | --- |
   | Claude Code | `claude plugin marketplace add benedya/dejavu`, then `claude plugin install dejavu@dejavu` |
   | Claude desktop app | In the plugin directory, **Add marketplace** `benedya/dejavu`, then install **dejavu** |
   | Codex | `codex plugin marketplace add benedya/dejavu`, then install **dejavu** from the plugin directory |
   | Others | See [How the plugin works](docs/plugin.md#other-ai-agents) |

2. Start the agent in your project's folder, and ask: "Set up Dejavu in this project." It asks for your app's address,
   then installs Dejavu and its browser, and creates the `dejavu/` folder. It changes nothing outside `dejavu/`,
   `package.json` and the lock file.
3. Restart the agent when it asks you to, so that the Dejavu MCP server starts.

 Run `claude plugin update dejavu@dejavu` to get a newer plugin.

### Manual installation

#### 1. Build Dejavu

Dejavu is not on npm yet, and the npm package called `dejavu` is a different project. So build it from this
repository:

```bash
git clone https://github.com/benedya/dejavu.git && cd dejavu
npm install
make pack                                   # writes build/dejavu-0.1.0.tgz
```

#### 2. Install it in your app

Copy the package into the app, so that the lock file points to a file that is committed with it, and install it with
your package manager:

```bash
cd /path/to/your-app
mkdir -p dejavu/vendor && cp /path/to/dejavu/build/dejavu-0.1.0.tgz dejavu/vendor/
npm i -D ./dejavu/vendor/dejavu-0.1.0.tgz   # or pnpm add -D, or yarn add -D
npx dejavu browser                          # the browser, once per computer
```

#### 3. Create the dejavu/ folder

```bash
npx dejavu init --base-url http://localhost:5173
```

`init` makes a `dejavu/` folder and changes nothing outside it:

```
dejavu/
  config.yaml      the app's address and connectors
  journeys/        the journeys, read by `run`, and where recordings are saved
  .gitignore       ignores the three below
  .env             test data, such as users and passwords, when you add it
  report/          reports of the last run
  .token           the side panel's token, when you use it
```

`dejavu/config.yaml` starts with the browser as its only connector, which is all a first journey needs:

```yaml
baseUrl: http://localhost:5173
journeys: journeys
connectors:
  browser: { builtin: playwright }   # Microsoft's Playwright MCP drives the page
```

Write `${env.APP_URL:-http://localhost:5173}` instead, if CI or a teammate runs the app somewhere else.
[docs/config.md](docs/config.md) describes every field.

#### 4. Install the plugin

Install the Dejavu plugin as in step 1 of [Using an AI agent](#using-an-ai-agent), then restart the agent. It gives the
agent the recording tools and the recording skill. The plugin's MCP server runs the Dejavu you installed in step 2.

## How to use it

1. Open your AI agent in the project where Dejavu is installed.
2. Type "Record a new journey".
3. Follow the agent's instructions. It asks what to do and what to check on the page and in the backend, one step at a
   time, and saves the journey in `dejavu/journeys/`.

To change a saved journey later, type "Edit the <name> journey".

[docs/journeys.md](docs/journeys.md) describes every field of a journey file.

## Test data and secrets

Test users, passwords and other test data go in `dejavu/.env`, next to the config, as `NAME=value` lines. Git ignores
it, and a variable that is set in the environment, as in CI, wins over the file. A journey uses a value as
`${env.SHOP_BUYER_PASSWORD}`.

```bash
# dejavu/.env
SHOP_BUYER_EMAIL=ada@shop.test
SHOP_BUYER_PASSWORD=ada-demo-password
```

- **What the agent sees:** while recording, the agent gets the names in `dejavu/.env`, never the values, so give them
  names that say what they are, such as `SHOP_BUYER_EMAIL`. It types `${env.SHOP_BUYER_PASSWORD}`, and Dejavu fills in the value just before the browser gets it.
- **Masking:** every value in `dejavu/.env`, and every `${env.X}` that a journey types or checks, is replaced with `***`
  in the console, the reports, the progress panel, browser traces and everything that goes back to the agent, page
  snapshots and database results included. Addresses such as `baseUrl` and connector URLs stay readable, and so do values
  shorter than 4 characters, so that a value such as `1` does not garble the output. Screenshots and videos cannot be
  masked, so a value that shows on the page, such as an email, can be seen in the screenshot of a failure.
- **Missing values:** a run stops before its first step, and names the variables it needs.

## Try the demo

The demo is a small shop with journeys already recorded. You need Docker as well.

```bash
git clone git@github.com:benedya/dejavu.git && cd dejavu
npm install
npm run build
npx playwright install chromium
cd examples/shop
make run-demo                       # starts the shop
make watch JOURNEY=guest-checkout   # replays the guest checkout in a browser
```

The shop opens at <http://localhost:3000>. Run `make test` to replay every journey in the console, and `make stop-demo`
to stop the shop.

## Commands

Run them in the app, or below it.

```text
dejavu init                  add Dejavu to this app (--base-url, --journeys)
dejavu run [journeys...]     replay journeys, by default all in the journeys folder
                                (--watch, --headed, --delay, --workers, --retries, --report-dir, --env-file)
dejavu validate [journeys...] check journeys without running them
dejavu browser               download the browser that Dejavu runs, once per computer
dejavu mcp                   the Dejavu MCP server, for an AI agent such as Claude Code (--headless)
dejavu mcp --http            the same over HTTP, for the Claude in Chrome side panel (--port)
dejavu token                 copy that server's secret token, and make one the first time
dejavu serve <name> <url>    a built-in connector as an MCP server on stdio (http)
```

Give a journey by its name, such as `npx dejavu run checkout`, or by its path. Add `--watch` to see it in a browser,
with a panel where you can pause and step through it. Use it only to look: the wait after each action can hide problems.

After a run, `dejavu/report/html/index.html` shows each failure with a screenshot and a trace. The exit code is 0 when
all passed, 1 when a journey failed, and 2 when the journeys could not run.

## Connectors

A connector is any MCP server, started by command or reached by URL. It is not the same as a connector in Claude: Dejavu
itself is one of those, when you record from the side panel. Put the ones every journey uses in the config:

```yaml
connectors:
  browser: { builtin: playwright }                                         # the page, through Playwright MCP
  db: { mcp: { url: "${env.OCTOQUERY_URL:-http://localhost:3100/mcp}" } }   # OctoQuery: one SQL tool per database
  api: { builtin: http, url: "${env.APP_URL}" }                             # calls the app's API (docs/http-connector.md)
  jobs: { mcp: { command: npx, args: ["-y", "some-mcp-server@1.2.3"] } }    # pin the version
  crm: { mcp: { url: "https://mcp.example.test", headers: { Authorization: "Bearer ${env.CRM_TOKEN}" } } }
```

A journey that acts on the page needs exactly one page connector. `do`, `expect.ui` and `capture` use it. The short forms
(`click`, `text`, `count` and so on) become Playwright locators, and a check retries until it passes or `within` runs out
(5 seconds by default). When a short form is not enough, call one of its tools directly, for example
`mcp: { connector: browser, tool: browser_hover, args: { target: "getByRole(\"link\", { name: \"Cart\" })" } }`.

Backend checks refuse a tool that declares that it changes data. OctoQuery runs each query in a read-only transaction.
An external server may not declare this, so still give it read-only credentials, and only for a test environment.
A `setup` or `teardown` that writes to the database needs an MCP server that allows writes, for example a second
OctoQuery with `MCP_READ_ONLY=false` and a user that can write, kept to a test environment. The demo has both: `db_read` is
read-only, and `db_write` can change every table.

## License

Dejavu is released under the [MIT License](LICENSE).
