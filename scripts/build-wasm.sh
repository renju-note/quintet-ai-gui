#!/usr/bin/env bash
# Builds the GUI's own WebAssembly module (crates/wasm: rules, records and
# quintet calls) into app/src/wasm-pkg. The engine's module comes prebuilt
# (scripts/fetch-engine.mjs).
set -euo pipefail

cd "$(dirname "$0")/.."

out=app/src/wasm-pkg
RUSTFLAGS="${RUSTFLAGS:+${RUSTFLAGS} }-C target-feature=+simd128" \
  cargo build --release -p quintet-ai-wasm --target wasm32-unknown-unknown
wasm-bindgen \
  --target web \
  --out-dir "$out" \
  target/wasm32-unknown-unknown/release/quintet_ai_wasm.wasm

if command -v wasm-opt >/dev/null 2>&1; then
  wasm-opt -O3 --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int \
    --enable-sign-ext --enable-reference-types --enable-multivalue \
    -o "$out/quintet_ai_wasm_bg.wasm" \
    "$out/quintet_ai_wasm_bg.wasm"
else
  echo "warning: wasm-opt not found; skipping Binaryen optimization" >&2
fi
