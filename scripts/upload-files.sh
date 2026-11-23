#!/bin/sh
# Uploads DIR's files to R2 under basic-auth-gateway/TAG/ with SHA256SUMS last, then checks them at FILES_URL.
# Usage: scripts/upload-files.sh TAG DIR   (needs aws, curl, R2_BUCKET, R2_ENDPOINT, FILES_URL and AWS credentials)
set -eu
tag=$1
dir=$(cd "$2" && pwd)
prefix="basic-auth-gateway/$tag"
fail() { echo "upload-files: $*" >&2; exit 1; }
s3() { aws --endpoint-url "$R2_ENDPOINT" "$@"; }

command -v aws > /dev/null || fail "the aws CLI is not installed"
[ -f "$dir/SHA256SUMS" ] || fail "$dir has no SHA256SUMS"
# A published tag is never overwritten; SHA256SUMS goes up last, so a failed upload can be rerun.
if s3 s3api head-object --bucket "$R2_BUCKET" --key "$prefix/SHA256SUMS" > /dev/null 2>&1; then
  fail "$prefix is already published"
fi

# put NAME CONTENT-TYPE [extra aws s3 cp flags]
put() {
  name=$1
  type=$2
  shift 2
  s3 s3 cp "$dir/$name" "s3://$R2_BUCKET/$prefix/$name" --only-show-errors \
    --cache-control 'public, max-age=31536000, immutable' --content-type "$type" "$@"
}
for path in "$dir"/*; do
  name=$(basename "$path")
  [ "$name" = SHA256SUMS ] && continue
  put "$name" application/octet-stream --content-disposition "attachment; filename=\"$name\""
done
put SHA256SUMS 'text/plain; charset=utf-8'

check=$(mktemp -d)
trap 'rm -rf "$check"' EXIT
for path in "$dir"/*; do
  name=$(basename "$path")
  curl -fsSo "$check/$name" "$FILES_URL/$prefix/$name"
  echo "$FILES_URL/$prefix/$name" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
done
cmp -s "$check/SHA256SUMS" "$dir/SHA256SUMS" || fail "the published SHA256SUMS differs from $dir/SHA256SUMS"
(cd "$check" && sha256sum -c --quiet SHA256SUMS) || fail "a published file doesn't match SHA256SUMS"
