#!/usr/bin/env bash
# Inkling-2-Mini on the bundled mainline llama.cpp b13004 (Vulkan, gfx1151).
# Fallback engine; the default is Gufo (scripts/run_gufo.sh).
#
# Requires the mainline-layout GGUF: models/.../UD-Q4_K_XL/mainline/Inkling-2-Mini-*.gguf
# (the root Unsloth looped file does not load in mainline llama.cpp).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="$ROOT/runtime/vulkan"
MODELS="$ROOT/models/Inkling-2-Mini-GGUF"
QUANT="${QUANT:-UD-Q4_K_XL}"
MODEL="${MODEL:-$MODELS/$QUANT/mainline/Inkling-2-Mini-$QUANT.gguf}"
MMPROJ="${MMPROJ:-$MODELS/$QUANT/mmproj-F16.gguf}"
DSPARK="${DSPARK:-$MODELS/$QUANT/mainline/dspark-Inkling-2-Mini-Q8_0.gguf}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8084}"
. "$ROOT/../ctx_helpers.sh"
load_saved_ctx "$ROOT" CTX 262144
BATCH="${BATCH:-4096}"
UBATCH="${UBATCH:-2048}"
THREADS="${THREADS:-16}"
THREADS_BATCH="${THREADS_BATCH:-32}"
NGL="${NGL:-999}"
ALIAS="${ALIAS:-inkling-2-mini}"
VISION="${VISION:-0}"
SPEC="${SPEC:-none}"            # none | dspark
SPEC_NMAX="${SPEC_NMAX:-5}"
NGLD="${NGLD:-99}"
REASONING_FORMAT="${REASONING_FORMAT:-auto}"
# Keep q8 quality by default; the GigaChat4 KV A/B does not transfer to this
# fallback stack (no measured data here), so override explicitly with
# KV_TYPE=q4_0 if cache size/bandwidth matters more than cache quality.
KV_TYPE="${KV_TYPE:-q8_0}"
LOG="${LOG:-$ROOT/logs/llama-server.log}"
PIDFILE="$ROOT/logs/llama-server.pid"

[ -x "$BUNDLE/llama-server" ] || { echo "runtime missing: $BUNDLE/llama-server" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL (ONLY=llama scripts/download_model.sh)" >&2; exit 1; }
mkdir -p "$ROOT/logs"

args=(
  -m "$MODEL" --alias "$ALIAS"
  --host "$HOST" --port "$PORT"
  -ngl "$NGL" --no-mmap
  -fa on --no-repack --fit off
  -c "$CTX" -b "$BATCH" -ub "$UBATCH"
  -ctk "$KV_TYPE" -ctv "$KV_TYPE"
  -t "$THREADS" -tb "$THREADS_BATCH" --cpu-strict 1
  --parallel 1
  --jinja
  --temp 1.0 --top-p 1.0 --top-k 0 --min-p 0.0
  --metrics
)
# Inkling's own chat template/parser shapes the thinking blocks; the generic
# deepseek mapping used by the Qwen/Ornith folders is not needed.
[ "$REASONING_FORMAT" = "auto" ] || args+=( --reasoning-format "$REASONING_FORMAT" )

if [ "$SPEC" = "dspark" ]; then
  if "$BUNDLE/llama-server" --help 2>&1 | grep -q 'draft-dspark'; then
    [ -f "$DSPARK" ] || { echo "drafter missing: $DSPARK" >&2; exit 1; }
    args+=( --spec-type draft-dspark --spec-draft-model "$DSPARK"
            --spec-draft-n-max "$SPEC_NMAX" --ngld "$NGLD" )
  else
    echo "warning: this llama.cpp build has no draft-dspark; running without speculation" >&2
  fi
elif [ "$SPEC" != "none" ]; then
  echo "SPEC must be none or dspark" >&2; exit 2
fi

if [ "$VISION" = "1" ]; then
  [ -f "$MMPROJ" ] || { echo "mmproj missing: $MMPROJ" >&2; exit 1; }
  args+=( --mmproj "$MMPROJ" )
fi

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT
echo "=== Inkling-2-Mini $QUANT (mainline llama.cpp) ==="
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS   ctx: $CTX   KV: $KV_TYPE   vision: $VISION"
echo "spec  : $SPEC"
"$BUNDLE/llama-server" "${args[@]}" "$@" 2>&1 | tee -a "$LOG"
