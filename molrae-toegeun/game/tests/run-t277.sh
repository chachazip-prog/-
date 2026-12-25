#!/usr/bin/env bash
# T-277 QA (game/ 에서): 레이스 위조 4종 + 서버 삭제·예산 컷오프
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p tests/.out/t277
npx esbuild tests/sim/t277-race.ts --bundle --platform=node --format=esm --log-level=warning --outfile=tests/.out/t277/t277.mjs
node --no-warnings tests/.out/t277/t277.mjs
