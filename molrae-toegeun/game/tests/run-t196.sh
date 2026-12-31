#!/usr/bin/env bash
# T-193 QA 실행 (game/ 에서: bash tests/run-t184.sh <스크립트 이름> [인자...])
# 측정 대상은 고정 스냅샷 tests/.out/t196-snap(측정 시점 bc2c43e의 game/ 사본, COMMIT 파일 참고).
# 테스트 파일(tests/lib·tests/sim/t168-*·t184-*)만 스냅샷에 복사해 번들한다. 이름은 sim/t189-<이름>.ts가 있으면 그것, 없으면 sim/t168-<이름>.ts.
# 스냅샷 만들기: (game/에서) git archive bc2c43e . | tar -x -C tests/.out/t196-snap && git rev-parse HEAD > tests/.out/t196-snap/COMMIT && ln -sfn ../../../node_modules tests/.out/t196-snap/node_modules
# 작업 트리 그대로 돌리려면 QA_LIVE=1. 출력 폴더 QA_OUT(기본 tests/.out/t196)
set -euo pipefail
cd "$(dirname "$0")/.."
what="${1:-balance}"; shift || true
root=$PWD
if [ "${QA_LIVE:-0}" = "1" ]; then base=$root; else
  base=$root/tests/.out/t196-snap
  mkdir -p $base/tests/lib $base/tests/sim
  cp tests/lib/*.ts $base/tests/lib/; cp tests/sim/t168-*.ts tests/sim/t184-*.ts tests/sim/t184-*.py tests/sim/t189-*.ts tests/sim/t193-*.ts tests/sim/t196-*.ts $base/tests/sim/ 2>/dev/null || true
fi
outdir=${QA_OUT:-$root/tests/.out/t196}
mkdir -p $outdir
src="tests/sim/t196-$what.ts"; [ -f "$base/$src" ] || src="tests/sim/t193-$what.ts"; [ -f "$base/$src" ] || src="tests/sim/t189-$what.ts"; [ -f "$base/$src" ] || src="tests/sim/t184-$what.ts"; [ -f "$base/$src" ] || src="tests/sim/t168-$what.ts"
out=$outdir/$what.mjs
(cd $base && npx esbuild "$src" --bundle --platform=node --format=esm --log-level=warning --outfile=$out)
cd $base && QA_OUT=$outdir QA_QA=$root/../qa node $out "$@"
