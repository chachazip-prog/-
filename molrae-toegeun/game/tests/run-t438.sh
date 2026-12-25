#!/usr/bin/env bash
# T-438: 하니스 번들. 사용: bash tests/run-t438.sh <이름(time)> <출력 mjs>
set -euo pipefail
cd "$(dirname "$0")/.."
npx esbuild "tests/sim/t438-$1.ts" --bundle --platform=node --format=esm --log-level=warning --outfile="$2"
