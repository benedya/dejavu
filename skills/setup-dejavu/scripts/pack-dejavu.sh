#!/bin/sh
# Builds Dejavu from its repository and writes the package to dejavu/vendor/ in the current folder, where the project
# installs it from. Dejavu is not on npm: the npm package called "dejavu" is a different project.
# Prints the path of the package. Everything else goes to stderr.
set -eu
project=$(pwd)
mkdir -p "$project/dejavu/vendor"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone --quiet --depth 1 git@github.com:benedya/dejavu.git "$tmp/dejavu" 2>/dev/null ||
  git clone --quiet --depth 1 https://github.com/benedya/dejavu.git "$tmp/dejavu" >&2
cd "$tmp/dejavu"
npm ci --workspaces=false --no-audit --no-fund --loglevel=error >&2
npm run --silent build >&2
rm -f "$project"/dejavu/vendor/benedya-dejavu-*.tgz
file=$(npm pack --ignore-scripts --silent --pack-destination "$project/dejavu/vendor")
echo "dejavu/vendor/$file"
