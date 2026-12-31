#!/usr/bin/env bash
# T-407: 스냅샷(game/ 사본)에 하니스를 복사해 번들. 사용: bash tests/run-t407.sh <스냅샷 경로> <출력 mjs>
set -euo pipefail
SNAP=$1; OUT=$2
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$SNAP/tests/sim"; cp "$here/sim/t407-crack.ts" "$SNAP/tests/sim/"
(cd "$SNAP" && npx esbuild tests/sim/t407-crack.ts --bundle --platform=node --format=esm --log-level=warning --outfile="$OUT")
