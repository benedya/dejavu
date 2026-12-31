# How to capture a value

A capture keeps a value that only exists while the journey runs, such as a new order's id, so that later checks can use
it as `${captured.name}`.

```yaml
  - name: Place the order
    do:
      - click: { role: button, name: Place order }
    capture:
      orderId: { from: url, regex: "/orders/(\\d+)$" }

  - name: The order is stored
    expect:
      backend:
        - connector: db
          tool: sql_shop_read
          args: { query: "select status from orders where id = '${captured.orderId}'" }
          expect:
            rows[0].status: confirmed
```

- **Where from:** the page (its URL, an element's text, a field's value or an attribute), a connector tool's answer
  (`from: mcp`), or the answer of a backend check (`capture` next to its `expect`).
- **When:** in a step, page captures run after the actions and page checks, and before the backend checks. So a backend
  check in the same step can already use the value. A backend check captures only once it has passed.
- **Waiting:** a page capture tries again for up to 5 seconds until it finds a value, and `regex` keeps its first group.
- **Nothing found:** the step fails and says what was missing.
- **How long it lives:** until the end of this run of this journey. Other journeys and later runs don't see it.
- **Checked early:** `dejavu validate` reports a `${captured.name}` used before the step that captures it.

In a query, a captured value may hold only letters, digits and `@ . _ + : -`, so the page can't change the query.
Put it in quotes all the same, as above, when the column holds text.

[Journey files](../journeys.md#capture-values-from-the-page) list every field of a capture.
