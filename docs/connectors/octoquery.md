# OctoQuery

[OctoQuery](https://github.com/benedya/octoquery) is an MCP server that runs SQL on a PostgreSQL, MySQL, MariaDB or SQL
Server database.

**Install:** not built in. Run it yourself, next to your test database:

```bash
git clone https://github.com/benedya/octoquery.git && cd octoquery
npm install
cp .env.example .env                               # set PORT=3100 and MCP_AUTH_ENABLED=false
cp mcp-sql-tools.example.json mcp-sql-tools.json   # list your test database, with a read-only user
npm run build && npm run start:prod
```

Then add it by its address:

```yaml
connectors:
  db: { mcp: { url: "${env.OCTOQUERY_URL:-http://localhost:3100/mcp}" } }
```

Each database in `mcp-sql-tools.json` becomes one tool, named by its `name`, such as `sql_main`. It takes the whole
query as text:

```yaml
    expect:
      backend:
        - connector: db
          tool: sql_main
          args: { query: "select status from orders where id = '${captured.orderId}'" }
          expect: { "rows[0].status": confirmed }
          within: 10s
```

- **Read-only:** it runs each query in a read-only transaction. Give it a database user that can only read, too.
- **Writing:** a `setup` or `teardown` that writes needs a second OctoQuery with `MCP_READ_ONLY=false` and a user that
  can write, kept to a test environment. The demo runs both, as `db_read` and `db_write`.
- **Values inside a query:** there are no query parameters, so a captured value or var inside a query may hold only
  letters, digits and `@ . _ + : -`. Dejavu refuses anything else.
