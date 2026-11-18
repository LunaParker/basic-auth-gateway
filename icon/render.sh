#!/bin/sh
# Renders icon/*.svg to extension/icons/*.png. CHROME: a Chromium or chrome-headless-shell binary.
set -eu
: "${CHROME:?set CHROME to a Chromium or chrome-headless-shell binary}"
cd "$(dirname "$0")"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

render() { # SOURCE SIZE ART
  pad=$(( ($2 - $3) / 2 ))
  printf '<body style="margin:0;background:transparent"><img src="%s" width="%s" height="%s" style="display:block;margin:%spx">' \
    "$PWD/$1" "$3" "$3" "$pad" > "$tmp/page.html"
  "$CHROME" --headless --window-size="$2,$2" --default-background-color=00000000 --hide-scrollbars \
    --screenshot="$PWD/../extension/icons/icon-$2.png" "file://$tmp/page.html" >/dev/null 2>&1
}

render icon-16.svg 16 16
render icon.svg 32 32
render icon.svg 48 48
render icon.svg 128 96 # the store wants 96px art inside 16px of clear padding
