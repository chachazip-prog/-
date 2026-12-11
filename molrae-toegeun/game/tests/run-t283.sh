#!/usr/bin/env bash
# T-283 QA (game/ 에서): 친구 고자질 동료 공정성. bash tests/run-t283.sh [시드=40] [워커=4] [첫날=6] [끝날=30]
# 작업 트리 그대로 측정. 출력 QA_OUT(기본 tests/.out/t283), 집계 python3 -I tests/sim/t283-snitch.py <출력 폴더>
set -euo pipefail
cd "$(dirname "$0")/.."
out=${QA_OUT:-$PWD/tests/.out/t283}
mkdir -p $out
npx esbuild tests/sim/t283-snitch.ts --bundle --platform=node --format=esm --log-level=warning --outfile=$out/t283.mjs
QA_OUT=$out node --no-warnings $out/t283.mjs "$@"
