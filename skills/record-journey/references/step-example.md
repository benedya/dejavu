# Example of a step

One action on a certain product, a page check, a value read from the page, and a database check that uses it. The app's
`dejavu/config.yaml` has `browser: { builtin: playwright }` for the page and a database connector called `db`. Any
connector works the same way: take its name from the config, and its tool and `args` from what `list_connectors` shows
for it.

```yaml
- name: Add the Enamel mug to the cart
  description: The cart is stored on the server, not only in the browser.
  do:
    - click: { testId: product-card, hasText: Enamel mug, within: { role: button, name: Add to cart } }
  expect:
    ui:
      - text: { testId: cart-count, equals: "1" }
    backend:
      - connector: db
        tool: query
        args:
          query: select quantity from cart_items where cart_id = '${captured.cartId}'
        expect:
          rows.length: 1
          rows[0].quantity: 1
        within: 5s
  capture:
    cartId: { from: attribute, target: { testId: cart-count }, attribute: data-cart-id }
```
