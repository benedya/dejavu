# How the plugin works

The plugin gives an AI agent, such as Claude Code, two skills and the Dejavu MCP server. It does not contain a working
Dejavu: that is installed in each project, and the plugin starts the one it finds there.

![In the AI agent, the plugin's MCP server runs the MCP server in the project, and the skills help create journeys in its dejavu/ folder.](images/plugin.png)

## 1. Installing the plugin

### Claude Code

```bash
claude plugin marketplace add benedya/dejavu
claude plugin install dejavu@dejavu
```

### Other AI agents

The plugin is compatible with [Agent Plugins](https://agent-plugins.org). If you use another AI agent, check the list of
[compatible clients](https://agent-plugins.org/compatible-clients).

## 2. What's inside

The plugin has three parts: a script that starts the Dejavu MCP server, and two skills, one to set up a project and one
to record journeys.

### MCP server

The MCP server gives the agent Dejavu's recording tools: it opens the browser, runs each action and check, and saves the
journey. Without it, the agent can only edit journey files by hand.

The plugin does not hold the server itself. Its script, `plugin/mcp.mjs`, starts the one installed in your project. The
agent runs the script when it starts, before you ask for anything. The script is small, uses only what Node has built
in, and does three things.

**It finds the project.** The plugin is installed in its own folder, but Dejavu must run in your project, where its
config and journeys are. So the script uses the first of these that is set and is not the plugin's folder:

1. `CLAUDE_PROJECT_DIR`: the folder you opened Claude Code in
2. `PWD`: the folder you started another agent in, such as Codex
3. The folder the script was started in

**It finds the project's Dejavu.** It looks for `node_modules/@benedya/dejavu` in that folder, then in each parent, so it
also works from a package inside a monorepo. It runs the package only when its `package.json` gives that name, because
the npm package called `dejavu` is a different project.

**It starts `dejavu mcp` there.** The server runs in the project folder, so it finds `dejavu/config.yaml` the way the
other commands do. The script passes the agent's messages straight through, stops the server when the agent stops it,
and ends when the server ends.

If the project has no Dejavu, the script ends with exit code 1 and this message:

```text
Dejavu is not installed in /path/to/your-app. Ask the AI agent to "set up Dejavu in this project", then restart the agent.
```

This is normal in a project that does not use Dejavu. The agent shows the server as failed, and the skills still work.

### Skill: setup-dejavu

The MCP server needs Dejavu installed in the project. This skill installs it and creates the `dejavu/` folder, in fixed
steps, so the agent does not have to work out how.

Ask the agent: "Set up Dejavu in this project." The [setup-dejavu skill](../skills/setup-dejavu/SKILL.md) then:

1. Stops early if `dejavu/config.yaml` already exists.
2. Asks for the address of your app. Your answer is the go-ahead.
3. Builds Dejavu from its repository and puts the package in `dejavu/vendor/`.
4. Installs that file as a dev dependency, and downloads the browser.
5. Runs `dejavu init`, which creates the `dejavu/` folder with its config.
6. Asks you to restart the agent.

The restart is needed because the script already ran, and stopped, when the agent started. Now it finds Dejavu.

### Skill: record-journey

The tools alone don't say what to ask you or which checks make a good journey. This skill does: it leads the recording
step by step, asking what to do, what to check on the page and what to check on the backend.

Ask the agent: "Record a journey", or "Edit the checkout journey". The
[record-journey skill](../skills/record-journey/SKILL.md) uses the MCP server's recording tools, and saves the journey
in `dejavu/journeys/`.

## 3. How it works together

```mermaid
sequenceDiagram
  actor You
  participant Agent as AI agent
  participant Script as plugin/mcp.mjs
  participant Server as dejavu mcp
  participant App as Browser and connectors

  Agent->>Script: start, with the agent
  Script->>Server: start the project's own copy
  You->>Agent: Record a journey
  Note over Agent: Loads the record-journey skill
  Agent->>Server: get_started
  Server-->>Agent: Instructions, app address, connectors
  Agent->>Server: start_journey
  Server->>App: Open the browser, connect the connectors
  You->>Agent: Open the catalog
  Agent->>Server: do_ui_step
  Server->>App: Open the page
  App-->>Server: The page and its requests
  Server-->>Agent: Recorded
  Agent->>Server: save_journey
  Note over Server: Writes dejavu/journeys/<name>.journey.yaml
```

The skill tells the agent what to ask and which tool to use. The server does the work. The agent's messages go through
the script, which does not read or change them. The browser and the connectors start only with `start_journey` or
`open_journey`, not when the agent starts.
