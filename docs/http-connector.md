# The http connector

Calls your app's API directly, without the browser. It is part of Dejavu, so there is nothing to install.

```yaml
# dejavu/config.yaml
connectors:
  api: { builtin: http, url: "${env.APP_URL}" }
```

Use it when the API already answers what you want to check, such as "is order 42 confirmed?". Use a database connector,
such as [OctoQuery](https://github.com/benedya/octoquery), when you need to look at the tables themselves.

## Tools

| Tool | Arguments | Use |
| --- | --- | --- |
| `get` | `path`, optional `headers` | Read-only, so checks can use it. |
| `request` | `method` (GET, POST, PUT, PATCH or DELETE), `path`, optional `headers`, optional `json` body | Can change data, so Dejavu refuses it in checks. Only for `setup` and `teardown`, for example to create test data. |

Both return `{ status, headers, body }`. `status` is the status code. `body` is parsed when it is JSON, and is text
otherwise.

- **Headers:** send a token with `headers`, such as `Authorization: "Bearer ${env.API_TOKEN}"`. There is no sign-in flow
  and no cookies are kept, so an API behind a sign-in needs a token.
- **Limits:** only paths on the connector's own `url` are allowed, and a request gives up after 10 seconds.

## Examples

A check that an order was confirmed:

```yaml
    expect:
      backend:
        - connector: api
          tool: get
          args: { path: "/api/orders/${captured.orderId}", headers: { Authorization: "Bearer ${env.API_TOKEN}" } }
          expect: { status: 200, "body.status": confirmed }
          within: 10s               # keep retrying, for work done in the background
```

Test data made before the flow:

```yaml
setup:
  - name: Add a test product
    call:
      - connector: api
        tool: request
        args: { method: POST, path: /api/products, json: { name: Test mug, price: 12 } }
```

To run it on its own as an MCP server, for example in the MCP Inspector: `npx dejavu serve http <url>`.
