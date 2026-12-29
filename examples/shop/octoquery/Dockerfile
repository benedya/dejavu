# OctoQuery (https://github.com/benedya/octoquery), used as it is. The commit is pinned so the setup is repeatable.
FROM node:22-alpine AS build
ARG OCTOQUERY_COMMIT=12b8012f65955f73b967b009a2d3f36478603bd9
RUN apk add --no-cache git
WORKDIR /octoquery
RUN git init -q && git remote add origin https://github.com/benedya/octoquery.git \
  && git fetch -q --depth 1 origin "$OCTOQUERY_COMMIT" && git checkout -q FETCH_HEAD
RUN npm ci --ignore-scripts && npm run build && npm prune --omit=dev --ignore-scripts

FROM node:22-alpine
WORKDIR /octoquery
COPY --from=build /octoquery/package.json ./
COPY --from=build /octoquery/node_modules ./node_modules
COPY --from=build /octoquery/dist ./dist
# docker-compose.yaml mounts mcp-sql-tools.json and sets MCP_READ_ONLY: one service reads, the other writes.
ENV NODE_ENV=production PORT=3100 MCP_AUTH_ENABLED=false MCP_READ_ONLY=true
USER node
EXPOSE 3100
CMD ["node", "dist/main"]
