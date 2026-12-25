#!/usr/bin/env bash
# T-360 QA (game/ 에서): t355 하네스를 일차별로 따로 돌림. bash tests/run-t360.sh <출력접두> [시드=30] [워커=4] [일차...=42 46 54 63]
# QA_LEGACY_BOT=1이면 변경 전 봇(단일 난수·막힘 무대응)
set -euo pipefail
cd "$(dirname "$0")/.."
pre=$1; n=${2:-30}; w=${3:-4}; shift 3 || true
days=${*:-42 46 54 63}
mkdir -p tests/.out
npx esbuild tests/sim/t355-pacing.ts --bundle --platform=node --format=esm --log-level=warning --outfile=tests/.out/t360-$pre.mjs
for d in $days; do
  out=$PWD/tests/.out/t360-$pre-d$d; mkdir -p $out
  QA_OUT=$out QA_D0=$d QA_D1=$d node --no-warnings tests/.out/t360-$pre.mjs $n $w
done
