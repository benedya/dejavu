# The framework itself. The demo shop, and its commands, are in demo/.
.PHONY: build test format publish

build:
	npm run build

# Unit tests of the framework.
test:
	npm test

# Format the code, here and in the demo shop, with Biome.
format:
	npm run format

# Publishes @benedya/dejavu to npm, from committed code only, after a clean build, the format check and the tests.
# make publish DRY_RUN=1 does everything except the upload, and shows what the package holds.
publish:
	@test -z "$$(git status --porcelain)" || { echo "Commit or stash your changes first."; exit 1; }
	@test -n "$(DRY_RUN)" || npm whoami >/dev/null 2>&1 || { echo "Sign in to npm first: npm login"; exit 1; }
	npm run build
	npm run format:check
	npm test
	npm publish --ignore-scripts $(if $(DRY_RUN),--dry-run)
