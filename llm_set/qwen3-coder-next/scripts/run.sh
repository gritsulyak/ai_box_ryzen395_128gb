#!/usr/bin/env bash
# Qwen3-Coder-Next (80B-A3B Qwen3-Next MoE, 3B active) on strix-halo-llamacpp
# (Vulkan, gfx1151). Single-file GGUF, no MTP head and no vision projector.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="$ROOT/runtime/vulkan"
QUANT="${QUANT:-UD-Q4_K_XL}"
MODELS="$ROOT/models/Qwen3-Coder-Next-GGUF"
MODEL="${MODEL:-$MODELS/Qwen3-Coder-Next-$QUANT.gguf}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8085}"
. "$ROOT/../ctx_helpers.sh"
load_saved_ctx "$ROOT" CTX 262144
BATCH="${BATCH:-8192}"
UBATCH="${UBATCH:-2048}"
THREADS="${THREADS:-16}"
THREADS_BATCH="${THREADS_BATCH:-32}"
NCMOE="${NCMOE:-0}"
ALIAS="${ALIAS:-qwen3-coder-next}"
# Optional prompt-lookup speculation for repetitive agentic edits; off by
# default because it is a no-op on novel code (see COMPARISON.md).
NGRAM="${NGRAM:-0}"
NGRAM_NMAX="${NGRAM_NMAX:-64}"
CACHE_REUSE="${CACHE_REUSE:-256}"
LOG="${LOG:-$ROOT/logs/llama-server.log}"
PIDFILE="$ROOT/logs/llama-server.pid"

[ -x "$BUNDLE/llama-server" ] || { echo "runtime missing: $BUNDLE/llama-server" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL (run scripts/download_model.sh)" >&2; exit 1; }
mkdir -p "$ROOT/logs"

# Qwen3-Coder-Next model card: temperature 1.0, top_p 0.95, top_k 40. The model
# is non-thinking and does not emit <think> blocks.
args=(
  -m "$MODEL" --alias "$ALIAS"
  --host "$HOST" --port "$PORT"
  -ngl 999 --n-cpu-moe "$NCMOE"
  -fa on
  --load-mode mmap --no-host --no-repack --fit off
  -c "$CTX" -b "$BATCH" -ub "$UBATCH"
  -ctk q8_0 -ctv q8_0
  -t "$THREADS" -tb "$THREADS_BATCH" --cpu-strict 1
  --parallel 1
  --jinja
  --temp 1.0 --top-p 0.95 --top-k 40 --min-p 0.0
  --metrics
)

[ "$CACHE_REUSE" -gt 0 ] && args+=( --cache-reuse "$CACHE_REUSE" )
[ "$NGRAM" = "1" ] && args+=( --spec-type ngram-mod --spec-ngram-mod-n-max "$NGRAM_NMAX" )

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT
echo "=== Qwen3-Coder-Next ($QUANT) ==="
echo "model : $MODEL"
echo "ctx   : $CTX   KV: q8_0   cache-reuse: $CACHE_REUSE"
echo "spec  : $([ "$NGRAM" = "1" ] && echo "ngram-mod n-max $NGRAM_NMAX" || echo off)"
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo "log   : $LOG"
echo

"$BUNDLE/llama-server" "${args[@]}" "$@" 2>&1 | tee -a "$LOG"
