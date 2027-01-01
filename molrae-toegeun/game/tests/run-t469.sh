#!/usr/bin/env bash
# T-469 게임 + 서버 통합 시험(가짜 인증). 저장소 데이터는 건드리지 않고, 서버 기능을 모두 켠 사본에서 돌림.
# 사용: bash tests/run-t469.sh [시나리오…]  (save invite league remove social ads noad down) — playwright 필요(NODE_PATH)
set -euo pipefail
cd "$(dirname "$0")/.."; R=$(cd .. && pwd); W=$(mktemp -d); export OUT="$W/shots" NODE_PATH="${NODE_PATH:-$(npm root -g)}"
mkdir "$W/game"; for f in index.html package.json tsconfig.json vite.config.ts apps-in-toss.config.ts src data assets phaser-custom vendor public scripts; do [ -e "$f" ] && cp -r "$f" "$W/game/"; done
ln -s "$R/game/node_modules" "$W/game/node_modules"; for d in art audio design; do ln -s "$R/$d" "$W/$d"; done
python3 - "$W/game/data" <<'P'
import json,sys
def on(o):
    if isinstance(o,dict):
        for k,v in o.items():
            if k=='enabled' and isinstance(v,bool): o[k]=True
            else: on(v)
    elif isinstance(o,list):
        for v in o: on(v)
for n in ('server','social','live'):
    p=f'{sys.argv[1]}/{n}.json'; d=json.load(open(p)); on(d)
    if n=='server': d['baseUrl']='http://localhost:8787'; d['features']={k: True for k in d['features']}
    json.dump(d,open(p,'w'),ensure_ascii=False)
P
node_modules/.bin/esbuild tests/lib/t469-server.ts --bundle --platform=node --format=esm --log-level=warning --outfile="$W/srv.mjs"
QA_SCHEMA="$R/server/schema.sql" node --no-warnings "$W/srv.mjs" & A=$!
(cd "$W/game" && exec node node_modules/.bin/vite --port 5179 --strictPort >"$W/vite.log" 2>&1) & B=$!
trap 'kill $A $B 2>/dev/null || true' EXIT
for _ in $(seq 60); do curl -fs -o /dev/null http://localhost:5179/ && break; sleep 0.5; done
node tests/browser/t469-integration.cjs "${@:-save}"; echo "화면: $OUT"
