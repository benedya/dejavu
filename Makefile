# The framework itself. The demo shop, and its commands, are in examples/shop.
.PHONY: build test pack

build:
	npm run build

# Unit tests of the framework.
test:
	npm test

# The package as a file that any app can install: npm i -D ./build/dejavu-0.1.0.tgz
pack: build
	@mkdir -p build
	npm pack --pack-destination build
