#!/usr/bin/env bash
# T-430: 하니스 번들. 사용: bash tests/run-t430.sh <이름(r1|time|crack|dev)> <출력 mjs>
set -euo pipefail
cd "$(dirname "$0")/.."
npx esbuild "tests/sim/t430-$1.ts" --bundle --platform=node --format=esm --log-level=warning --outfile="$2"
