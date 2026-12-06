#!/usr/bin/env bash
# Local preview includes drafts; the regular `hugo` build excludes them.
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v hugo >/dev/null 2>&1; then
  echo 'Hugoが見つかりません。brew install hugo を実行してください。' >&2
  exit 1
fi
exec hugo server --bind 127.0.0.1 --baseURL http://localhost:1313/ \
  --buildDrafts --disableFastRender --noHTTPCache
