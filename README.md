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

You need Node 22 or newer. Until the package is published, build it here and install the file:

```bash
make pack                                   # in this repo: writes build/dejavu-0.1.0.tgz
npm i -D /path/to/dejavu-0.1.0.tgz       # in your app
npx playwright install chromium             # once per computer
npx dejavu init
```

`init` makes the `dejavu/` folder and puts everything inside it. Nothing outside the folder changes:

```
dejavu/
  config.yaml      the app's address and connectors
  journeys/        the journeys, read by `run`, and where recordings are saved
  .env             test data, such as users and passwords (git ignores it)
  report/          reports of the last run (git ignores it)
  .token           the side panel's token (git ignores it)
  .gitignore       made by init, for the three above
```

Then add your connectors. Paths in the config are from the `dejavu/` folder:

```yaml
# dejavu/config.yaml
baseUrl: ${env.APP_URL:-http://localhost:3000}
journeys: journeys                 # default
reportDir: report                  # default
connectors:
  browser: { builtin: playwright }
  db: { mcp: { url: "${env.OCTOQUERY_URL:-http://localhost:3100/mcp}" } }
  api: { builtin: http, url: "${env.APP_URL:-http://localhost:3000}" }
http: { port: 3333, tokenFile: .token }   # defaults, for recording from the side panel
```

Every journey gets `baseUrl` and these connectors. A journey can still set its own `baseUrl`, add a connector, or replace
one by using the same name. Commands find `dejavu/config.yaml` by looking in the current folder and then in each parent,
the way git finds `.git`. An app that still has `dejavu.config.yaml` in its root gets told what to move where.

### Test data and secrets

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
database through it. Set `APP_PORT`, `DB_PORT` or `OCTOQUERY_PORT` if a port is taken, and then `APP_URL` or
`OCTOQUERY_URL` for the journeys. `make stop-demo` stops everything. `make test JOURNEY=checkout`
runs one journey, and `make watch` runs them in a visible browser with the progress panel.

To see a backend failure that the page does not show, run `docker compose stop octoquery` and then the journeys again.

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
dejavu mcp                   recording server for an agent such as Claude Code (--headless)
dejavu mcp --http            the same over HTTP, for the Claude in Chrome side panel (--port)
dejavu token                 copy that server's secret token, and make one the first time
dejavu skill [file]          write the record-journey skill as a zip, to upload in Claude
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
other step to open it too. **Pause** stops before the next action or check. While paused, **Run next action** or
**Run next check** runs just that one, and **Play** continues. The panel closes 10 seconds after the end, unless you
press **Keep open**. **Minimize** turns the panel into a small bar with the current step; click the bar to get it back.

A watched run is for looking, not for testing: the delay can hide problems that only show at full speed. Leave `--delay`
out of real test runs.

Exit codes: 0 all passed, 1 a journey failed, 2 the journeys could not run.

## Journey format

[checkout.journey.yaml](examples/shop/dejavu/journeys/checkout.journey.yaml) is a complete example. The
[JSON Schema](schema/journey.schema.json) describes every field, and
[another one](schema/config.schema.json) describes the config.

**Order inside a step:** `do`, then `expect.ui`, then `capture`, then `expect.state`.

**State checks** all have the same shape, whatever the connector:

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

A connector is any MCP server, started by command or reached by URL. It is not the same as a connector in Claude: Inside
Out itself is one of those, when you record from the side panel. Put the ones every journey uses in the config:

```yaml
connectors:
  browser: { builtin: playwright }                                         # the page, through Playwright MCP
  db: { mcp: { url: "${env.OCTOQUERY_URL:-http://localhost:3100/mcp}" } }   # OctoQuery: one SQL tool per database
  api: { builtin: http, url: "${env.APP_URL}" }                             # GET requests to the app's API
  jobs: { mcp: { command: npx, args: ["-y", "some-mcp-server@1.2.3"] } }    # pin the version
  crm: { mcp: { url: "https://mcp.example.test", headers: { Authorization: "Bearer ${env.CRM_TOKEN}" } } }
```

A journey that acts on the page needs exactly one page connector. `do`, `expect.ui` and `capture` use it. The short forms
(`click`, `text`, `count` and so on) become Playwright locators, and a check retries until it passes or `within` runs out
(5 seconds by default). When a short form is not enough, call one of its tools directly, for example
`mcp: { connector: browser, tool: browser_hover, args: { target: "getByRole(\"link\", { name: \"Cart\" })" } }`.

State checks refuse a tool that declares that it changes data. OctoQuery runs each query in a read-only transaction.
An external server may not declare this, so still give it read-only credentials, and only for a test environment.
A `setup` or `teardown` that writes to the database needs an MCP server that allows writes, for example a second
OctoQuery with `MCP_READ_ONLY=false` and a user that can write, kept to a test environment. The demo's OctoQuery is
read-only.

## Recording with an agent

Add the recording server to your agent. For Claude Code, from the app's folder:

```bash
claude mcp add dejavu -- npx dejavu mcp
```

Dejavu opens its own browser through Playwright MCP, with the app and the connectors from the config. Then describe
the flow: "Open the catalog, a list of products should appear. Add the first one to the cart, and there should be a new
entry in the database." The agent follows the [record-journey skill](skills/record-journey/SKILL.md),
which the server also hands out. It only records actions and checks that work, and refuses this run's generated and
captured values when they are typed as literals. The journey is saved in the journeys folder, without the settings that
come from the config. Review the file, then commit it.

To try the recording tools by hand, without an agent, run `make inspect` in the demo. It opens the MCP Inspector.

### Install the skill with skills.sh

The skill can also be installed into your agent's own skills folder with the [skills](https://www.skills.sh/) CLI,
from the app's folder:

```bash
npx skills add benedya/dejavu --skill record-journey               # asks which agents to install it for
npx skills add benedya/dejavu --skill record-journey -a claude-code # Claude Code only, into .claude/skills
```

Add `-g` to install it for your user instead of this app, and run `npx skills update` to get a newer version. The skill
only guides the agent: it records nothing without the Dejavu MCP server, so add that too, as shown above.

## Recording from the Claude in Chrome side panel

Here Claude clicks in your own Chrome, and Dejavu checks the system and saves the journey. Claude reaches its own
connectors from the internet, so this needs a tunnel. The demo's Makefile uses [zrok](https://zrok.io).

```bash
npx dejavu mcp --http                    # first terminal: the server, on this computer only (make serve)
zrok share public http://127.0.0.1:3333     # second terminal: prints the public address (make tunnel)
npx dejavu token                         # copies the secret token (make token)
npx dejavu skill                         # writes dejavu/record-journey.zip (make skill)
```

Add a custom connector in Claude with the public address plus `/mcp`, and the token as its API key. Upload
`dejavu/record-journey.zip` in Claude under Skills, so that Claude records one step at a time. It is the same skill as above.
Stop the tunnel when you are done: whoever has the token can read the test database and save journeys in the journeys
folder.

The server takes the app and the connectors from the config. A journey that arrives over HTTP leaves them out, cannot have
`setup` or `teardown`, and cannot call the page connector's tools directly, because those can run any code in the browser.
Its replay still goes through Playwright MCP. Delete the token file and restart to get a new token.

## Development

```bash
make build     # the framework
make test      # its unit tests
make pack      # the package file, for another app
```
