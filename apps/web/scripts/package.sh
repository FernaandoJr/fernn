#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
stage=$(mktemp -d)
mkdir -p "$stage/runtime"
cp -a .next/standalone/. "$stage/runtime/"
cp -R public "$stage/runtime/apps/web/"
cp -R .next/static "$stage/runtime/apps/web/.next/"
cd "$stage"
if find runtime -name '.env*' -o -name '*.pem' -o -name '*.key' | grep -q .; then
 echo "Unexpected credentials in standalone build" >&2
 exit 1
fi
if [ -e runtime/apps/web/tests ]; then
 echo "Unexpected web tests in standalone build" >&2
 exit 1
fi
tar czf runtime.tar.gz runtime
cp "$root/scripts/start.mjs" "$root/squarecloud.app" .
printf '%s\n' '{"name":"fernn-web","private":true,"version":"1.0.0","scripts":{"start":"node start.mjs"}}' > package.json
zip -q -0 "$root/fernn-web.zip" start.mjs package.json squarecloud.app runtime.tar.gz
