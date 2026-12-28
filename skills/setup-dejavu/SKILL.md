---
name: setup-dejavu
description: Set up Dejavu end-to-end tests in a project, by an AI agent such as Claude or Codex. It installs Dejavu and its browser, creates the dejavu/ folder and config for the app, and connects the Dejavu MCP server. Use when the person says "set up Dejavu", "add Dejavu to this project", "install Dejavu", or wants to record a journey and the Dejavu tools are missing.
---

# Setting up Dejavu in a project

You are an AI agent (such as Claude or Codex). Follow these steps exactly, in this order, in the folder you were started
in. That folder is the project.

**Do nothing else.** Do not explore the project, read its files, look in parent folders, list MCP servers, check
versions, run a test journey or verify anything that a step does not say. Ask only the one question in step 2. If a
command fails, show its error to the person and stop: do not try another way.

## 1. Already set up?

```bash
test -f dejavu/config.yaml && echo set-up
```

If it prints `set-up`, go to step 6.

## 2. Ask for the address

Send this, with nothing added, and wait for the answer:

> I'll install Dejavu and its browser as dev dependencies, create a `dejavu/` folder with its config, and connect the
> Dejavu MCP server, after which you restart me. Nothing outside `dejavu/`, `package.json` and the lock file changes.
>
> What is the address of your front end, for example http://localhost:3000?

The answer is the go-ahead. Use the address as the person gave it.

## 3. Build Dejavu

Dejavu is not on npm yet: the npm package called `dejavu` is a different project, so never install `dejavu` by name.
Run the script next to this file, from the project. It writes the package to `dejavu/vendor/`, so the lock file points to
a file that is committed with the project, and prints its path:

```bash
sh <this skill's folder>/scripts/pack-dejavu.sh
```

## 4. Install it

Use the package manager of the lock file, with the path that step 3 printed:

| Lock file | Command |
| --- | --- |
| `package-lock.json` | `npm install -D <path>` |
| `pnpm-lock.yaml` | `pnpm add -D <path>` |
| `yarn.lock` | `yarn add -D <path>` |

If the project's own instructions that you already have, such as `AGENTS.md` or `CLAUDE.md`, say that package commands
run somewhere else, such as in a container, run this one there. Everything else runs here, on this computer, because
Dejavu and its browser run here. Then download the browser:

```bash
npx --no-install dejavu browser
```

## 5. Create the dejavu/ folder

```bash
npx --no-install dejavu init --base-url <the address>
```

## 6. Connect the Dejavu MCP server

If you came with the **Dejavu plugin**, it provides the server already: skip to step 7. Otherwise run the line for the
AI agent you are, once:

```bash
claude mcp add dejavu -- npx --no-install dejavu mcp    # Claude Code
codex mcp add dejavu -- npx --no-install dejavu mcp     # Codex
```

If it says that `dejavu` already exists, that is fine.

## 7. Finish

Send this, and stop:

> Dejavu is set up for <the address>. Restart me in this folder so that I can use its recording tools, then say
> "record a journey". To check the database or an API too, add a connector to `dejavu/config.yaml`; test users go in
> `dejavu/.env`, which you fill in yourself.
