# How to wait longer for a slow request

A check waits only for a short time by default. Set `within` on a check that needs longer, such as one that waits for
a slow API call or a background job:

```yaml
    expect:
      ui:
        - response: { method: POST, url: /api/orders, status: 201 }
          within: 20s
      backend:
        - connector: db
          tool: sql_shop_read
          args: { query: "select status from orders where id = '${captured.orderId}'" }
          expect:
            rows[0].status: confirmed
          within: 30s
```

`within` takes a time such as `500ms`, `10s` or `1m`, and goes next to the check, not inside `response`. It's the
most a check waits: it passes as soon as it fits.

| Check | Waits by default | Asks again every |
| --- | --- | --- |
| Page checks, including [the browser's own requests](browser-requests.md) | 5s | 100ms |
| Backend checks | no wait, checks once | 500ms |

- **A slow response still counts.** Dejavu watches the page's requests from before the step's actions until the step
  ends. A request that a click sent counts when its response arrives, as long as that's within the time.
- **Each connector call** may take up to 15s, also while `within` retries.
- **Fixed times:** an action may take up to 10s and loading a page up to 30s. They can't be changed, and there is no
  setting for the whole project. Set `within` on each check that needs more.
