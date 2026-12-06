#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
exec node cms/server.mjs
