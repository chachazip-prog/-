#!/usr/bin/env bash
# T-470 광고 흐름 시험(몇 초)
set -e
cd "$(dirname "$0")/.."
mkdir -p node_modules/.cache
node_modules/.bin/esbuild tests/t470-ads.test.ts --bundle --platform=node --format=esm --log-level=warning '--define:import.meta.env={}' '--define:import.meta.glob=GLOB' '--banner:js=import{readdirSync as RD,readFileSync as RF}from"node:fs";const GLOB=()=>Object.fromEntries(RD("data").filter(f=>f.endsWith(".json")).map(f=>["../../data/"+f,JSON.parse(RF("data/"+f,"utf8"))]));' --outfile=node_modules/.cache/t470.mjs
node node_modules/.cache/t470.mjs
