#!/bin/sh
# Builds the extension zips into dist/: the unpacked build keeps the manifest key, the store build drops it.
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

cp -R "$root/extension" "$stage/unpacked"
rm -rf "$stage/unpacked/test"
cp -R "$stage/unpacked" "$stage/store"
jq 'del(.key)' "$root/extension/manifest.json" > "$stage/store/manifest.json"

mkdir -p "$out"
unpacked="$out/basic-auth-gateway-extension-$tag.zip"
store="$out/basic-auth-gateway-store-$tag.zip"
rm -f "$unpacked" "$store"
(cd "$stage/unpacked" && zip -qrX "$unpacked" . -x '*.DS_Store')
(cd "$stage/store" && zip -qrX "$store" . -x '*.DS_Store')

for zip in "$unpacked" "$store"; do
  unzip -Z1 "$zip" | grep -qx manifest.json || fail "$zip has no manifest.json at its root"
  if unzip -Z1 "$zip" | grep -q '^test/'; then fail "$zip contains the tests"; fi
done
unzip -p "$unpacked" manifest.json | jq -e 'has("key")' > /dev/null || fail "the unpacked build lost its key"
unzip -p "$store" manifest.json | jq -e 'has("key") | not' > /dev/null || fail "the store build still has a key"

echo "$unpacked"
echo "$store"
