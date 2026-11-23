#!/bin/sh
# Renders the Chrome Web Store screenshots into store/screenshots/ from the real options page plus store/mock.js,
# and the small promo tile into store/promo/.
# Needs CHROME set to a full Chrome or Chromium binary (not chrome-headless-shell), python3, perl and network access for Rubik.
set -eu
# The refusal time and date format in the mock must not depend on the machine.
export TZ=America/Toronto

: "${CHROME:?set CHROME to a Chrome or Chromium binary}"
root=$(cd "$(dirname "$0")/.." && pwd)
out="$root/store/screenshots"
port=${PORT:-8768}
site=$(mktemp -d)
server=
cleanup() {
  if [ -n "$server" ]; then
    kill "$server" 2> /dev/null || true
    wait "$server" 2> /dev/null || true
  fi
  rm -rf "$site"
}
trap cleanup EXIT

cp -R "$root/extension" "$site/extension"
cp -R "$root/store" "$site/store"
perl -pi -e 's#(<script type="module" src="options.js">)#<script src="/store/mock.js"></script>$1#' "$site/extension/options/options.html"
grep -q 'store/mock.js' "$site/extension/options/options.html" || { echo "render.sh: could not add the mock to options.html" >&2; exit 1; }

python3 -m http.server "$port" --bind 127.0.0.1 --directory "$site" > /dev/null 2>&1 &
server=$!
tries=0
until curl -fs "http://127.0.0.1:$port/store/frame.css" > /dev/null; do
  tries=$((tries + 1))
  [ "$tries" -lt 50 ] || { echo "render.sh: the local server did not start" >&2; exit 1; }
  sleep 0.1
done

shoot() {
  "$CHROME" --headless=new --disable-gpu --no-first-run --user-data-dir="$site/profile" \
    --blink-settings=preferredColorScheme=1 --force-color-profile=srgb --lang=en-US \
    --run-all-compositor-stages-before-draw --hide-scrollbars --virtual-time-budget=8000 "$@" > /dev/null 2>&1
}

# A dialog inside a scaled iframe paints only partly in headless Chrome, so screenshot 3 gets its dialog as an image.
shoot --window-size=695,730 --force-device-scale-factor=0.8 \
  --screenshot="$site/store/add-dialog.png" "http://127.0.0.1:$port/extension/options/options.html#add"

mkdir -p "$out"
for page in "$root"/store/[0-9]-*.html; do
  name=$(basename "$page" .html)
  shoot --window-size=1280,800 --screenshot="$out/$name.png" "http://127.0.0.1:$port/store/$name.html"
  echo "$out/$name.png"
done

mkdir -p "$root/store/promo"
shoot --window-size=440,280 --screenshot="$root/store/promo/small-tile.png" "http://127.0.0.1:$port/store/promo-small.html"
echo "$root/store/promo/small-tile.png"
