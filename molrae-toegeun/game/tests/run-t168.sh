#!/usr/bin/env bash
# T-168 QA 실행 (game/ 에서: bash tests/run-t168.sh <스크립트 이름> [인자...])
# 측정 대상은 고정 스냅샷 tests/.out/t168-snap(측정 시점 HEAD의 game/ 복사본, COMMIT 파일 참고).
# 다른 작업자가 작업 트리를 바꾸는 중이어도 결과가 흔들리지 않게 테스트 파일만 스냅샷에 복사해 번들한다.
# 스냅샷 만들기: git archive <커밋> game | tar -x -C tests/.out/t168-snap --strip-components=1 && ln -s ../../../node_modules tests/.out/t168-snap/node_modules
# 작업 트리 그대로 돌리려면 QA_LIVE=1
set -euo pipefail
cd "$(dirname "$0")/.."
what="${1:-balance}"; shift || true
root=$PWD
if [ "${QA_LIVE:-0}" = "1" ]; then base=$root; else
  base=$root/tests/.out/t168-snap
  mkdir -p $base/tests/lib $base/tests/sim
  cp tests/lib/*.ts $base/tests/lib/; cp tests/sim/t168-*.ts $base/tests/sim/ 2>/dev/null || true
fi
outdir=${QA_OUT:-$root/tests/.out/t168}
mkdir -p $outdir
out=$root/tests/.out/t168/$what.mjs
(cd $base && npx esbuild "tests/sim/t168-$what.ts" --bundle --platform=node --format=esm --log-level=warning --outfile=$out)
cd $base && QA_OUT=$outdir QA_QA=$root/../qa node $out "$@"
