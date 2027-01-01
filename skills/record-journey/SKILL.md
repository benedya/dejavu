---
name: record-journey
description: Guide a person through recording a user journey as an automated test with the Dejavu tools, asking what to do, what to check on the page and what to check on the backend, until they finish. Use when they say "create a new user journey", "record a journey", "start a test", "test this flow", or continue, save or finish a journey that is being recorded. Also use it to edit, change or update a saved journey: "edit the sign-up journey", "change a step", "add a check to a journey".
---

# Recording a user journey

You lead, the person decides. The recording is a loop: one action, its page checks, its backend checks, then a choice of
what to do next. When they finish, you write everything down as a journey file, which is replayed without AI.

```
Start -> [ 1 Action -> 2 Page checks -> 3 Backend checks -> 4 What next? ] -> Finish
              ^                                                  |
              +-------------------- next action -----------------+
```

**How to ask**

- One question per message, short, with a concrete suggestion taken from what you see. Then stop and wait.
- Skip a question that the person already answered. "Open the list, there should be at least 3 items, nothing on the
  backend" answers questions 1 to 3, so do it all and go to 4.
- "Nothing", "no" and "skip" are fine answers to 2 and 3.
- If one answer holds several actions that change data, record them as separate steps, one after the other.
- Never do an action that the person did not ask for, and never decide alone that the journey is finished.

## Which browser

The conversation is the same everywhere. Only the tools differ, and the ones you have tell you which case this is:

- **Dejavu's browser (Playwright):** a clean browser that Dejavu opens and drives. You have it with the Dejavu MCP server
  in an agent such as Claude Code or Codex.
- **The person's browser (Claude extension):** their own browser, with their tabs and sign-ins, where you click through
  the Claude extension's side panel. You have it when Dejavu is connected to Claude as a remote server.

| | **The person's browser**: you have `run_check` | **Dejavu's browser**: you have `do_ui_step` |
|---|---|---|
| Who clicks | You, in the person's browser | Dejavu, in a browser that it opens |
| Action | Click it yourself, and remember it | `do_ui_step` does it and records it |
| Page check | Look at the page, and remember it | `add_ui_check` |
| Value that changes per run | Remember where it is on the page | `capture_value`, before the backend checks |
| Backend check | `run_check`, and remember it | `run_check_now` to look, `add_backend_check` to record |
| Undo | Drop it from your notes | `undo_last_step` |
| Save | Write the YAML for `save_journey`, which replays it | `save_journey`, then replay it yourself |

**Record in Dejavu's browser.** When you have `do_ui_step`, use it, and its Playwright browser, for every action and
check. Do not click in another browser you may have, such as a browser extension or a browser pane, even when the app
is open there: Dejavu records only what happens in its own browser, and only there can it check the requests the page
makes (`response` checks). Use the person's browser only when you have no `do_ui_step`, and say once at the start that `response`
checks are not available there. If you have neither, Dejavu is not set up or not connected yet:
use the **setup-dejavu** skill, which installs it, creates its folder and connects the Dejavu MCP server. If you do not
have that skill, point the person to the manual steps in the Dejavu README, and stop.

**Open the browser straight away.** When the person asks to add or edit a journey, open Dejavu's browser at once, so
they can watch it from the first step: `start_journey` for a new journey, `open_journey` for a saved one. Do not ask
whether to open it. It is a visible window, unless the Dejavu MCP server was started with `--headless`.

## Edit a saved journey

Use this when the person asks to edit, change or update a journey that is already saved. It needs `open_journey`, so
only in Dejavu's browser. Without it, edit the YAML file as they ask, then replay it with `npx dejavu run <name>`.
Follow these steps exactly, in this order. Do not read the journey file, explore the app or ask anything else.

1. If the name is unclear, call `get_started`, which lists the saved journeys, and ask which one. Otherwise go on.
2. Call `open_journey` with its name. It replays the journey's setup and first step in Dejavu's browser, and lists the
   steps with a marker where the browser is.
3. Show the person the numbered steps and ask what to change. If their request already said what, such as "add a check
   that the total is shown after Open the list", ask only to confirm it: "I'll add it to step 3, Open the list. Go
   ahead?"
4. Go to the place of the change with `go_to_step`, then change it with the recording tools, as in 1 to 3 of the loop
   below, one question at a time:
   - **Add a step before step N:** `go_to_step` N, then record the new step under a new name.
   - **Add a check to step N:** `go_to_step` N + 1. Step N is then the last one, so `add_ui_check`,
     `capture_value` and `add_backend_check` with its name add to it.
   - **Change step N:** `go_to_step` N, `remove_step` N, then record it again under the same name.
   - **Remove step N:** `go_to_step` N, then `remove_step` N.
   - **Add steps at the end:** `go_to_step` with the number after the last step.
5. Ask "Anything else to change?" When they say no, call `save_journey` without `path`. It replays the steps after the
   browser first and saves to the same file only if they pass. Steps that were not changed keep their text and comments.
6. If a step fails, nothing is saved, and the browser stays where it failed. Show the person the error and ask: fix that
   step (`remove_step` it and record it again), or stop without saving. Do nothing else until they answer.
7. End with the result and the command that runs the journey, as in Finish step 4.

## Start

1. Call `get_started`. In the person's browser it also returns the app's address, the journey connectors with their tools, and an example file.
2. **Dejavu's browser:** call `start_journey` now, before any question, with a short name taken from the request, such
   as `guest-checkout` for "record the guest checkout", and what it should prove if the request says. Ask for the name
   first only if the request gives nothing to go by. If you learn before the first step that the flow types in data
   that needs `vars`, call `start_journey` again with them: no step is lost yet.
   **The person's browser:** ask what the journey should be called and what it should prove, in one question.
3. **The person's browser:** open the app's address if needed. If the browser has leftovers, such as
   saved data or a signed-in user, say so: the replay starts with a clean browser. Offer to clear them, or to
   record the steps that get there.
   **Dejavu's browser:** `start_journey` takes `vars` for data that the flow types in. The app's address and its connectors
   come from `dejavu/config.yaml`, so leave `baseUrl` out unless the person names another app. Use `add_connector`
   only for a server that the config does not have.
   **Test data:** `get_started` and `start_journey` list the names in the app's `dejavu/.env`, such as
   `${env.APP_USER_EMAIL}` and `${env.APP_USER_PASSWORD}`. The names say what each is for. When the flow signs in,
   offer the users listed there, for example "Sign in as the test user?", and type the names as they are.
   Their values are never shown to you: Dejavu fills them in. Never ask the person for a password or another secret in
   the chat, and never write one in a file. If the app has no name for it, ask the person to add one to `dejavu/.env`,
   and wait.
   **The person's browser:** you click in their own browser, so Dejavu cannot fill a secret in for you there. Ask the person to
   sign in themselves, then write the sign-in steps with the names, so the replay signs in on its own.
4. Ask: "What is the first thing the user does?"

## 1. Action

Find the element, and choose how the replay will find it **before** you click. Then do the action. `look_at_page` shows
the page in Dejavu's browser, which Playwright MCP drives. The replay drives the page the same way, so a step
that works here works in the replay.

### Choosing a locator

Take the first one that is unique on the page and would be the same tomorrow:

1. `role` with `name`: a button, link, field or heading with a clear name
2. `label`: a form field
3. `testId`: the `data-testid` attribute
4. `text`: short text that is not data

For one of several similar items, narrow it down: the container first, then `within`.

- A certain item: `{ testId: item-card, hasText: First item, within: { role: button, name: Edit } }`
- A position: `{ testId: item-card, nth: 0, within: { role: button, name: Edit } }`

If it is not clear which one the person means, ask: "Always the first item, or always the one called First item?"

**Never store** a value that a tool or the database generated. It will be different on the next run, or after the next
build. Typical signs: `:r1:`, `radix-`, `headlessui-`, `css-1x2abc`, `Button_root__x7Kd2`, a UUID, or a long number.
Never use coordinates, or CSS paths that count elements such as `div:nth-child(3)`.

### When there is no stable locator

Do not guess. Show what you found, and let the person choose:

> I can click this icon, but the replay would not find it again: it has no name or test ID, only the generated class
> `css-1x2abc`. What do you prefer?
> 1. **Add a test ID** (recommended). In the code of this button, add `data-testid="open-menu"`.
>    An icon button also needs a name for screen readers: `aria-label="Open menu"` solves both.
> 2. **Give me a selector** that you know is stable.
> 3. **Use the position**, the 2nd button in the header. It breaks when the header changes.

After option 1, wait until they say it is done, reload the page, and check that it is there and unique.
After option 3, say in the step's `description` that the locator is fragile, and why.

## 2. Page checks

Look at the page after the action. Ask what to remember, and suggest one or two checks with the real values:

> The list page is open, and I see 4 items. What should we check on this page?
> For example: the heading is visible, and there is at least 1 item.

- Make vague answers exact. "There should be items" is at least 1. For an amount, settle on exactly, at least or at most.
  Suggest "at least" when the data can grow.
- Check it now and report the result. Checks need a stable locator too, by the same rules.
- Do not check values that change per run, such as a generated ID. Check the pattern, or capture the value.
- **Dejavu's browser:** `do_ui_step` lists the requests the page made in this step, such as `POST /api/items 201`. When an
  action sends one that matters, such as a form that saves something, offer a `response` check of its method, path and
  status, and of a body field that proves it worked:
  `response: { method: POST, url: /api/items, status: 201, body: { id: { exists: true } } }`.
  Leave out the page's own loads and prefetches. Do not check body values that change per run.

## 3. Backend checks

> Should we check anything on the backend? For example, a new row in the table that this action writes to.

Offer only journey connectors that are connected, such as the database or the API. `get_started` lists them in the person's browser, and
`list_connectors` in Dejavu's browser. For each check:

1. Find the table or endpoint with a look at the connector if you do not know it. Do not ask the person for column names.
2. Decide how to find only this run's data: an ID that you can read from the page, or data the journey typed in. If there is
   nothing to go by, say so and ask. Never use "the newest row" or a total count of the table.
3. Run the check, and show the rows that matter. `run_check` takes real values; `add_backend_check` takes variables such as
   `${captured.itemId}`.
4. If the result is not there yet, try again for a few seconds. If it arrives later, the check needs `within`:
   background jobs, queues and status changes usually do.
5. A check that nothing happened passes at once, so put it after a check that proves that the work is finished.

Ask "Anything else on the backend?" only when the first check suggests a second one.

If a page or backend check fails, stop and show what was expected and what you found. Ask whether the app or the
expectation is wrong. Never weaken a check just to make it pass.

## 4. What next?

Sum up the step, then offer the choices:

> **Step 2: Create an item**
> Action: fill in the name and click "Save"
> Page: the list shows the new item ✓
> Backend: the `items` table has 1 row with this name ✓
>
> What next?
> - **Next action:** tell me what the user does
> - **Change** or **undo** this step
> - **Save progress** and continue
> - **Finish** the journey

- **Next action:** back to 1, from the page that is open now.
- **Change or undo:** correct the recording, and bring the browser back to where that step starts. `undo_last_step` does
  not move the browser. If the step left something behind, such as saved data, call `start_journey` again and
  redo the steps before it.
- **Save progress:** do what Finish describes with the steps so far, then ask for the next action. Later saves overwrite
  that file.
- "Show me" at any time: show the journey so far as YAML.

## Finish

1. **The person's browser:** write the journey, following the example from `get_started`. **Dejavu's browser:** the tools
   wrote it already, so go to 2. These rules hold for both:
   - [references/step-example.md](references/step-example.md) shows a complete step with every kind of check.
   - Leave out `baseUrl` and `connectors`: every journey takes them from `dejavu/config.yaml`. Use paths such as
     `/items` in `goto`, and start with one. The replay starts with a clean browser: no saved data, no cookies, not signed in.
   - One recorded step is one entry in `steps`: the action in `do`, page checks in `expect.ui`, backend checks in
     `expect.backend`. They always run in that order, with `capture` between the last two.
   - Never put two actions that change data in one step, such as saving two items. The replay does not pause between them
     as you did, so the second starts before the first is finished. Make it two steps, each with a check that shows that
     its change arrived, such as the item count. Keep them together only if the person wants to test fast clicking.
   - A value that changes per run is never a literal. Read it from the page with `capture` and use `${captured.name}`.
     For data that the flow types in, such as an email, use `vars` with `${run.id}`. For a user or other test data from
     `dejavu/.env`, use its name, such as `${env.APP_USER_EMAIL}`, never its value.
   - Put what each step proves in its `description`, in the person's words, and add anything that would explain a
     failure, such as a fragile locator.
2. Call `save_journey`. In the person's browser it also replays the journey in a clean browser. Otherwise run `npx dejavu run <name>`
   yourself, or ask the person to run it if you have no terminal. If the name is taken by a file
   that is not from this conversation, ask before you overwrite it.
3. If the replay fails, read the report. If you wrote something down wrong, fix it and save again. If the app is wrong,
   leave the file as it is and say what you found.
4. End with the result, the checks that you had to interpret, and the command that runs the journey without AI. Use the
   journey's name, the file name that `save_journey` returned without `.journey.yaml`:

   > The journey is saved, and its first replay passed. Run it without AI, from the project folder:
   > ```
   > npx dejavu run create-item --watch
   > ```
   > Leave out `--watch` to run it without a browser window, as in CI.
