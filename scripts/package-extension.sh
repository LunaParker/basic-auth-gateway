#!/bin/sh
# Builds the Chrome Web Store zip into dist/. The store refuses a manifest key, so the zip has none.
# Usage: scripts/package-extension.sh [TAG]   (TAG defaults to v<manifest version>)
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
out="$root/dist"
version=$(jq -r .version "$root/extension/manifest.json")
tag=${1:-v$version}

fail() {
  echo "package-extension: $*" >&2
  exit 1
}

case $tag in
  "v$version" | "v$version"-*) ;;
  *) fail "tag $tag does not match manifest version $version" ;;
esac

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT

cp -R "$root/extension" "$stage/store"
rm -rf "$stage/store/test"
jq 'del(.key)' "$root/extension/manifest.json" > "$stage/store/manifest.json"

mkdir -p "$out"
store="$out/basic-auth-gateway-store-$tag.zip"
rm -f "$store"
(cd "$stage/store" && zip -qrX "$store" . -x '*.DS_Store')

unzip -Z1 "$store" | grep -qx manifest.json || fail "$store has no manifest.json at its root"
if unzip -Z1 "$store" | grep -q '^test/'; then fail "$store contains the tests"; fi
unzip -p "$store" manifest.json | jq -e 'has("key") | not' > /dev/null || fail "$store still has a key"

echo "$store"
