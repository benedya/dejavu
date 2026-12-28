---
name: setup-dejavu
description: Set up Dejavu end-to-end tests in a project, by an AI agent such as Claude or Codex. It installs Dejavu and its browser, creates the dejavu/ folder and config for the app, and connects the Dejavu MCP server. Use when the person says "set up Dejavu", "add Dejavu to this project", "install Dejavu", or wants to record a journey and the Dejavu tools are missing.
---

# Setting up Dejavu in a project

You are an AI agent (such as Claude or Codex). Use this when the person asks to add or set up Dejavu, or wants to record
a journey and you have no Dejavu tools (`get_started` is missing). You need a terminal in the app's folder. Without one, point the person to the manual steps
in the Dejavu README, and stop.

## 1. Look first, change nothing

- Is there a `dejavu/config.yaml` in this folder? Then Dejavu is already set up here: skip to step 5, which connects
  its MCP server.
- Is Dejavu installed: is `dejavu` in the app's `package.json` and in `node_modules/dejavu`? Then skip step 3. Do not go
  by a `dejavu` command alone: one installed for the whole computer may be another version.
- **The front end's address.** Never assume one. If you can see the person's browser, for example through a browser
  extension or a browser pane, take the address of the tab where the app is open: its scheme, host, port and the path where
  the app starts. If no tab shows the app, or you cannot see a browser, ask: "What is the address of your front end?"
  Then check that it answers.
- Find the package manager from the lock file: `package-lock.json` npm, `pnpm-lock.yaml` pnpm, `yarn.lock` yarn.

## 2. Ask once

Tell the person in one message what you will do, and wait for their yes:

> To record journeys here I will:
> 1. install Dejavu and its browser as dev dependencies,
> 2. create a `dejavu/` folder with the config, pointing at <the front end's address>,
> 3. connect the Dejavu MCP server to me, then you restart me so that I can see its recording tools.
>
> Nothing outside `dejavu/`, `package.json` and the lock file changes. Go ahead?

If you took the address from the browser, say so, so that the person can correct it. If it does not answer, say that
too, and ask whether the app is running.

## 3. Install Dejavu

Dejavu is not on npm yet. The npm package called `dejavu` is a different project: never install it. Build Dejavu from
its repository in a temporary folder and install the file:

```bash
git clone --depth 1 git@github.com:benedya/dejavu.git /tmp/dejavu-src   # or https://github.com/benedya/dejavu.git
cd /tmp/dejavu-src && npm install && npm run build && npm pack --pack-destination /tmp
cd -                                                                     # back to the app
npm i -D /tmp/dejavu-*.tgz                                               # pnpm add -D, yarn add -D
npx playwright install chromium
```

If the clone is refused, the repository is private: ask the person for access, and stop.

## 4. Create the dejavu/ folder

```bash
npx dejavu init --base-url <the front end's address>
```

This writes `dejavu/config.yaml` with the browser as its only connector, `dejavu/journeys/` and `dejavu/.gitignore`.
Then ask, one question at a time:

- **The backend:** "Should journeys also check the database or an API?" For an API, add
  `api: { builtin: http, url: "<the API's address>" }` under `connectors`. For a database, suggest
  [OctoQuery](https://github.com/benedya/octoquery), a read-only SQL server, and add `db: { mcp: { url: "<its address>/mcp" } }`
  once it runs. Never put a password in the config: use `${env.NAME}`.
- **Test users:** "Do journeys sign in?" If so, ask the person to put the user in `dejavu/.env` themselves, as
  `NAME=value` lines such as `APP_USER_EMAIL=...` and `APP_USER_PASSWORD=...`. Never ask for a password in the chat, and
  never write one yourself.

After each change to the config, run `npx dejavu validate` and fix what it reports. "No *.journey.yaml files found"
only means that there are no journeys yet.

## 5. Connect the Dejavu MCP server

Add `npx dejavu mcp` as an MCP server of the AI agent you are, run from the app's folder:

```bash
claude mcp add dejavu -- npx dejavu mcp     # Claude Code, for this folder only
codex mcp add dejavu -- npx dejavu mcp      # Codex, for every folder: start Codex in the app's folder
```

If it says that a server named `dejavu` already exists, it is added: go on. Another AI agent adds MCP servers in its own
way, with the same command. A new server shows up only after the AI agent
restarts. Tell the person:

> Dejavu is set up. Restart me in this folder so that I can use its tools, and then say "record a journey".

Stop here. After the restart, "record a journey" starts the **record-journey** skill.
