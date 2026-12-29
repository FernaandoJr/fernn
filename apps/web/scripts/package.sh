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
credential=$(find runtime \( -name '.env*' -o -name '*.pem' -o -name '*.key' -o -name '*.crt' \) -print -quit)
if [[ -n "$credential" ]]; then
 echo "Unexpected credentials in standalone build" >&2
 exit 1
fi
for forbidden in apps/web/tests apps/bot packages/database; do
  if [[ -e "runtime/$forbidden" || -L "runtime/$forbidden" ]]; then
    echo "Unexpected $forbidden in standalone build" >&2
    exit 1
  fi
done
tar czf runtime.tar.gz runtime
cp "$root/scripts/start.mjs" "$root/squarecloud.app" .
printf '%s\n' '{"name":"fernn-web","private":true,"version":"1.0.0","scripts":{"start":"node start.mjs"}}' > package.json
zip -q -0 "$root/fernn-web.zip" start.mjs package.json squarecloud.app runtime.tar.gz
