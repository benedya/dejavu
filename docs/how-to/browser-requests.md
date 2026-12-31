# How to check the browser's own requests

Your app's page sends these requests, not Dejavu. Dejavu only watches them in the browser. To have Dejavu call the API
itself, use the [http connector](../connectors/http.md).

A journey can check the response to such a request, such as the POST behind a "Place order" button:

```yaml
    do:
      - click: { role: button, name: Place order }
    expect:
      ui:
        - response: { method: POST, url: /api/orders, status: 201, body: { id: { exists: true }, customer.name: John } }
```

- **What it sees:** the page's fetch and XHR requests, and page loads, in the same tab, during that step only.
- **How:** Playwright listens from outside the page, so your app isn't changed.
- **When it passes:** when any response that matches `method` and `url` also fits `status` and `body`, within 5
  seconds. For a slow request, see [how to wait longer](wait-longer.md).
- **Exact values:** a bare value means equals, so `customer.name: John` passes only for John. Case counts, `201` and `"201"`
  are the same, and `${vars.name}` works too.

Use it to prove what the page sent and got back. Use the http connector or a database connector to check what the
server stored.

**Limits**
- It can check a response, but not capture a value from it yet. Read the value from the page with `capture` instead.
- It works only in the browser that Dejavu drives, not when recording in your own browser through the Claude extension.
- It doesn't see WebSockets, or requests your server makes to other services.

[Journey files](../journeys.md) describe the `url`, `status` and `body` matchers.
