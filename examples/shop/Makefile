# The demo shop uses Dejavu like any other app: everything it keeps is in the dejavu/ folder.
PORT ?= 3333
JOURNEY ?=

.PHONY: run-demo stop-demo test watch inspect serve tunnel token skill

# Start the shop with its database and OctoQuery, and wait until it answers on http://localhost:3000.
run-demo: dejavu/.env
	docker compose up -d --build --wait

# The journeys' test data, such as the buyer's sign-in. An existing file is kept.
dejavu/.env:
	cp dejavu/.env.example dejavu/.env

stop-demo:
	docker compose down

# Replay every journey, or one: make test JOURNEY=dejavu/journeys/checkout.journey.yaml
test:
	npx dejavu run $(JOURNEY)

# The same, in a visible browser with the progress panel.
watch:
	npx dejavu run $(JOURNEY) --headed --delay 2s

# Try the recording tools by hand in the MCP Inspector.
inspect:
	npx -y @modelcontextprotocol/inspector npx dejavu mcp

# Recording from the Claude in Chrome side panel: the server, a public tunnel to it, and its token.
serve:
	npx dejavu mcp --http --port $(PORT)

tunnel:
	zrok share public http://127.0.0.1:$(PORT)

token:
	npx dejavu token

skill:
	npx dejavu skill
