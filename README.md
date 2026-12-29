# Dejavu

End-to-end testing for the UI and the system state behind it.

A **journey** is a YAML file that describes a user flow: what the user does, what the page should show, and what the
system should look like afterwards (database rows, API responses). An agent can help you write it. Replaying it
uses plain MCP clients, with no AI, so the runner decides pass or fail by fixed rules.

## Principle: the work is done through MCP connectors

Dejavu does not drive the browser or reach the backend itself. Every action and every check goes through an MCP
connector that the app names:

- **The page** goes through [Microsoft's Playwright MCP server](https://github.com/microsoft/playwright-mcp)
  (`browser: { builtin: playwright }`). Clicks, typing, page checks, captures, the failure screenshot and the trace all
  come from its tools.
- **The backend** goes through other MCP servers. The demo checks its database through
  [OctoQuery](https://github.com/benedya/octoquery). Dejavu ships only a small `http` connector, and has no database
  or email code of its own.

Dejavu decides what to call, in which order, and whether the answer passes. So a journey can test anything that has
an MCP server, and recording with an agent and replaying in CI use the same tools.

Dejavu is installed into the app it tests. Everything Dejavu keeps in that app is in one `dejavu/` folder: the config
with the app's address and connectors, the journeys, the test data and the reports. The framework only records and
replays journeys.

| Folder | What it is |
| --- | --- |
| `src`, `bin`, `schema`, `skills` | The framework: the runner, the CLI, the JSON Schemas, the recording MCP server and the agent skill |
| `examples/shop` | A small shop (Next.js, Postgres and OctoQuery) that uses Dejavu like any other app |

## Add it to your app

You need Node 22 or newer, and your app running on your computer, for example on `http://localhost:5173`. There are
two ways to start.

**Let an AI agent set it up.** Install the Dejavu plugin. It holds the two skills, `setup-dejavu` and
`record-journey`, and the Dejavu MCP server, the small program that gives the agent its recording tools.

| AI agent | Install |
| --- | --- |
| Claude Code | `claude plugin marketplace add benedya/dejavu`, then `claude plugin install dejavu@dejavu` |
| Claude desktop app | In the plugin directory, **Add marketplace** `benedya/dejavu`, then install **dejavu** |
| Codex | `codex plugin marketplace add benedya/dejavu`, then install **dejavu** from the plugin directory |
| Others | The skills only: `npx skills add benedya/dejavu --skill setup-dejavu record-journey`, from the app's folder |

Then start the agent in the app's folder and ask: "Set up Dejavu in this project." The `setup-dejavu` skill has it
install Dejavu and its browser, run `dejavu init`, fill in the config for your app, and connect the Dejavu MCP server
(with the plugin, it is already there). It asks before it changes the project, and never asks for a password: test users
go in `dejavu/.env`, which you fill in yourself. The MCP server starts only once Dejavu is installed and the agent
restarts, so it asks you to restart it. Then say "record a journey".

The plugin's MCP server runs the Dejavu installed in the project the agent works in, and never downloads one. In a
project without Dejavu it does not start, and says why. The plugin has been tried with Claude Code; Codex and other
agents that read [Agent Plugins](https://agent-plugins.org/) should work the same way. Run `claude plugin update
dejavu@dejavu` to get a newer version.

**Or do it by hand.** The steps below take an app from nothing to a first passing journey.

### 1. Install Dejavu

Dejavu is not on npm yet, so build it from this repository and install the file into your app:

```bash
git clone git@github.com:benedya/dejavu.git && cd dejavu
npm install
make pack                                   # writes build/dejavu-0.1.0.tgz
```

```bash
cd /path/to/your-app
npm i -D /path/to/dejavu/build/dejavu-0.1.0.tgz
npx dejavu browser                          # the browser, once per computer
```

The npm package called `dejavu` is a different project, so Dejavu will need another name, such as a scoped one, when it
is published. Then the first two commands become one `npm i -D`.

### 2. Create the dejavu/ folder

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

### 3. Write a first journey

Save this as `dejavu/journeys/home.journey.yaml`, with a heading and a link that your home page really has:

```yaml
name: Open the home page
steps:
  - name: The home page shows its heading
    do:
      - goto: /
    expect:
      ui:
        - visible: { role: heading, name: Welcome }
  - name: The About link opens the About page
    do:
      - click: { role: link, name: About }
    expect:
      ui:
        - url: { contains: /about }
```

`role` and `name` are what a screen reader announces, so they stay stable when the markup changes.
[docs/journeys.md](docs/journeys.md) lists every action and check.

### 4. Run it

```bash
npx dejavu validate             # checks the config and the journeys, without running anything
npx dejavu run home             # runs dejavu/journeys/home.journey.yaml
npx dejavu run home --watch     # the same in a visible browser, 2 seconds per action
npx dejavu run                  # every journey
```

The terminal shows each step with ✓ or ✗. After a failure it shows what was expected and what was found, and
`dejavu/report/html/index.html` has a screenshot and a trace that replays every action.

### 5. Install the recording skill

The skill teaches an AI agent how to record a journey with you: what to ask, which checks to add, and how to save the
file. Install it with the [skills](https://www.skills.sh/) CLI, from the app's folder:

```bash
npx skills add benedya/dejavu --skill record-journey                # asks which agents to install it for
npx skills add benedya/dejavu --skill record-journey -a claude-code  # Claude Code only, into .claude/skills
```

Add `-g` to install it for your user instead of this app, and run `npx skills update` to get a newer version. The skill
records nothing by itself: the agent also needs the Dejavu MCP server from the next step.

### 6. Record journeys with an AI agent

Instead of writing journeys by hand, describe a flow to an AI agent and record it step by step. The agent clicks
through your app, adds the checks you ask for, and saves the journey file. Add the Dejavu MCP server to the agent: a
small program on your computer that gives the agent the recording tools, and that the agent starts by itself. For
Claude Code, from the app's folder:

```bash
claude mcp add dejavu -- npx dejavu mcp
```

Then ask: "Record a journey: open the home page, click About, and check that the About page shows the team." Other
agents that support MCP servers should work with `npx dejavu mcp` too, but only Claude Code has been tried. See
[Recording with an agent](#recording-with-an-agent).

### 7. Check the system behind the page

To check the database, an API or anything else, add an MCP server for it as a connector. For a Postgres or MySQL
database, [OctoQuery](https://github.com/benedya/octoquery) gives a read-only SQL tool:

```yaml
connectors:
  browser: { builtin: playwright }
  db: { mcp: { url: "http://localhost:3100/mcp" } }
  api: { builtin: http, url: "http://localhost:5173" }   # calls your API, see docs/http-connector.md
```

A step can then check what the page did, for example that an order was saved:

```yaml
    capture:
      orderId: { from: url, regex: "/orders/(\\d+)$" }   # read from an address such as /orders/42
    expect:
      backend:
        - connector: db
          tool: sql_main            # OctoQuery's tool for the database named main
          args: { query: "select status from orders where id = '${captured.orderId}'" }
          expect: { "rows[0].status": confirmed }
          within: 10s               # keep retrying, for work done in the background
```

Give such servers read-only access to a test database. The [demo](#try-the-demo) runs OctoQuery next to its database.

### 8. Add test users and secrets

When a journey signs in, put the user in `dejavu/.env`, which git ignores, and use it by name:

```bash
# dejavu/.env
APP_USER_EMAIL=tester@example.test
APP_USER_PASSWORD=a-test-password
```

```yaml
      - fill: { label: Email, value: "${env.APP_USER_EMAIL}" }
      - fill: { label: Password, value: "${env.APP_USER_PASSWORD}" }
```

Dejavu shows these values as `***` everywhere, and an agent that records sees only the names. See
[Test data and secrets](#test-data-and-secrets).

### 9. Run it in CI

Start the app, then run every journey. Set the test data as environment variables instead of `dejavu/.env`:

```bash
npm ci
npx playwright install --with-deps chromium
npx dejavu run                  # exit code 0: all passed, 1: a journey failed, 2: could not run
```

Keep `dejavu/report/` as a build artifact: it has the HTML report, `junit.xml`, and the screenshot and trace of each
failure.

### 10. Commit

Commit `dejavu/config.yaml`, `dejavu/.gitignore` and `dejavu/journeys/`. Never commit `dejavu/.env`.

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
- **From the side panel:** a journey may use only the names in `dejavu/.env`, not the rest of the environment.

## Try the demo

You need Docker as well.

```bash
npm install
npm run build
npx playwright install chromium
cd examples/shop
make run-demo
make test
```

The shop is at <http://localhost:3000>. `make run-demo` also starts [OctoQuery](https://github.com/benedya/octoquery) at
<http://localhost:3100/mcp>, built from a pinned commit, with the shop's read-only database user. The journeys check the
database through it. A second OctoQuery at <http://localhost:3101/mcp> can write, for `setup`. Set `APP_PORT`,
`DB_PORT`, `OCTOQUERY_READ_PORT` or `OCTOQUERY_WRITE_PORT` if a port is taken, and then `APP_URL`, `OCTOQUERY_READ_URL` or
`OCTOQUERY_WRITE_URL` for the journeys. A shop database from before `db_read` and `db_write` lacks their users: `docker compose down -v`
in `examples/shop` deletes that database, and `make run-demo` creates a new one. `make stop-demo` stops everything. `make test JOURNEY=guest-checkout`
runs one journey, and `make watch` runs them in a visible browser with the progress panel.

To see a backend failure that the page does not show, run `docker compose stop octoquery-read` and then the journeys again.

The shop has three demo users. A guest can shop and check out, and a signed-in user's cart and orders are stored under
their account.

| Email | Password |
| --- | --- |
| `ada@shop.test` | `ada-demo-password` |
| `grace@shop.test` | `grace-demo-password` |
| `alan@shop.test` | `alan-demo-password` |

The signed-in journey starts on the login page and signs in with `SHOP_BUYER_EMAIL` and `SHOP_BUYER_PASSWORD` from
`dejavu/.env`, which `make run-demo` copies from `dejavu/.env.example` the first time. Edit that file, or set the variables, to sign in as Grace. A user keeps one cart
between visits, so journeys that run at the same time should each sign in as a different user. The users
are created with a fresh database: after pulling this change, run `docker compose down -v` in `examples/shop` once,
which deletes the demo's data, and then `make run-demo`.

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

A journey can be given by its name, such as `npx dejavu run checkout`, which finds
`dejavu/journeys/checkout.journey.yaml` from anywhere in the app. A file or folder path works too.

`run` writes the report folder with an HTML report, `junit.xml`, and for each failure a screenshot and a Playwright
trace from Playwright MCP. Each journey gets its own Playwright MCP server and a fresh browser profile, so journeys can run
in parallel.

To watch a journey, add `--watch`, such as `npx dejavu run checkout --watch`. It shows the browser and waits 2 seconds
after each action. Give another wait in seconds, such as `--watch 5` or `--watch 0.5`. It does what `--headed --delay 2s`
does. Two windows open: the progress panel at the left, and
the browser that Playwright MCP drives next to it, with a mouse pointer that moves to each element, an outline around
it and a ring where it clicks. The active step is open; click any
other step to open it too. Each line has its key from the journey file, such as `do`, `expect.ui` or `expect.backend`. **Pause** stops before the next action or check. While paused, **Run next action** or
**Run next check** runs just that one, and **Play** continues. The panel closes 10 seconds after the end, unless you
press **Keep open**. **Minimize** turns the panel into a small bar with the current step; click the bar to get it back.

A watched run is for looking, not for testing: the delay can hide problems that only show at full speed. Leave `--delay`
out of real test runs.

Exit codes: 0 all passed, 1 a journey failed, 2 the journeys could not run.

## Journey format

[docs/journeys.md](docs/journeys.md) describes every field of a journey, and [docs/config.md](docs/config.md) every
field of the config. [signed-in-checkout.journey.yaml](examples/shop/dejavu/journeys/signed-in-checkout.journey.yaml) is a complete example.

**Order inside a step:** `do`, then `expect.ui`, then `capture`, then `expect.backend`.

**Backend checks** all have the same shape, whatever the connector:

```yaml
- connector: db                   # an entry in `connectors`
  tool: sql_shop                  # an MCP tool of that connector, here OctoQuery's
  args: { query: "select status, created_at from orders where id = '${captured.orderId}'" }
  expect: { "rows[0].status": confirmed }
  within: 10s                     # retry every 500 ms until it passes; without it, check once
  capture: { orderDate: "rows[0].created_at" }   # optional
```

- **Matchers:** `equals`, `contains`, `matches`, `count`, `exists`, `absent`, `gt`, `lt`. A bare value means `equals`.
  `12` and `"12"` are equal, because YAML, captures and database drivers disagree on types.
- **Variables:** `${env.X}`, `${env.X:-default}`, `${run.id}`, `${vars.x}`, `${captured.x}`. Write `$${` for a literal `${`.
- **Values inside a query:** OctoQuery takes the whole query as text, with no parameters. So a captured value or var
  inside a `query` or `sql` argument is refused if it has a quote or a backslash, because it could change the query.
- **`within` in a target** (`{ testId: product-card, nth: 0, within: { role: button } }`) narrows down to something inside
  the element.
- **`description`** (optional, on a step or on the journey) says what it proves, and anything that helps explain a
  failure. The terminal prints a step's description under it when it fails, and the progress panel shows it when you
  point at the step.
- **`setup` and `teardown`** take the same steps, plus `call`, which may use tools that change data. Teardown also runs
  after a failed step.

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

## Recording with an agent

Add the Dejavu MCP server to your agent. For Claude Code, from the app's folder:

```bash
claude mcp add dejavu -- npx dejavu mcp
```

Dejavu opens its own browser through Playwright MCP, with the app and the connectors from the config. Then describe
the flow: "Open the catalog, a list of products should appear. Add the first one to the cart, and there should be a new
entry in the database." The agent follows the [record-journey skill](skills/record-journey/SKILL.md),
which you installed in step 5, and which the Dejavu MCP server's `get_started` tool also hands out. It only records actions and checks that work, and refuses this run's generated and
captured values when they are typed as literals. The journey is saved in the journeys folder, without the settings that
come from the config. Review the file, then commit it.

### Editing a saved journey

Ask the agent: "Edit the checkout journey." It opens the journey in Dejavu's browser, runs its first step, lists the
steps and asks what to change. It then replays up to the step in question, where you can add, change or remove steps
and checks as when recording. When you're done, it replays the steps after the change, and saves to the same file only
if they still pass. Steps that you didn't change keep their text and comments.

To try the recording tools by hand, without an agent, run `make inspect` in the demo. It opens the MCP Inspector.

## Recording from the Claude in Chrome side panel

Here Claude clicks in your own Chrome, and Dejavu checks the system and saves the journey. Recording in Dejavu's own browser
(above) is preferred: only there can a journey check the requests the page makes (`response` checks). Claude reaches its own
connectors from the internet, so this needs a tunnel. The demo's Makefile uses [zrok](https://zrok.io).

```bash
npx dejavu mcp --http                    # first terminal: the server, on this computer only (make serve)
zrok share public http://127.0.0.1:3333     # second terminal: prints the public address (make tunnel)
npx dejavu token                         # copies the secret token (make token)
```

Add a custom connector in Claude with the public address plus `/mcp`, and the token as its API key. There is no skill
to install here: the Dejavu MCP server's `get_started` tool gives Claude the same recording instructions as the skill.
Stop the tunnel when you are done: whoever has the token can read the test database and save journeys in the journeys
folder.

The server takes the app and the connectors from the config. A journey that arrives over HTTP leaves them out, cannot have
`setup` or `teardown`, and cannot call the page connector's tools directly, because those can run any code in the browser.
Its replay still goes through Playwright MCP. Delete the token file and restart to get a new token.

## The plugin

The repository is also the plugin. Claude Code reads `.claude-plugin/plugin.json` and `.mcp.json`, and its marketplace
`.claude-plugin/marketplace.json`. Codex and other agents read `plugin.json` and `mcp.json`, and Codex its marketplace
`.agents/plugins/marketplace.json`. All share `skills/`. Both MCP files start `plugin/mcp.mjs`, which finds the project
and runs its own `dejavu mcp`. Keep each pair in sync, and bump `version` in both manifests on every release. Check it
with `claude plugin validate .`.

## Development

```bash
make build     # the framework
make test      # its unit tests
make pack      # the package file, for another app
```
