#!/usr/bin/env bash
# GigaChat4-37B-A4B (37B-A4B hybrid GDN + DSA/MLA MoE, 256K daily context,
# 1M override, MTP) on llama.cpp/Vulkan (gfx1151). Q4_K_M weights; q8_0 KV
# daily, f16 KV at CTX >= 524288 (measured +27% deep prefill); Q8_0 weights
# remain available via QUANT=Q8_0.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="${BUNDLE:-$ROOT/runtime/vulkan}"
QUANT="${QUANT:-Q4_K_M}"
MODELS="$ROOT/models/GigaChat4-37B-A4B-GGUF"
MODEL="${MODEL:-$MODELS/GigaChat4-37B-A4B-$QUANT/GigaChat4-37B-A4B-$QUANT.gguf}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8086}"
. "$ROOT/../ctx_helpers.sh"
load_saved_ctx "$ROOT" CTX 262144   # saved by op_ctx.py; CTX=... overrides
BATCH="${BATCH:-8192}"
# ubatch 2048 trips the amdgpu compute-ring watchdog (vk::DeviceLostError)
# from ~64K depth on gfx1151; 1024 is the largest measured-safe value.
UBATCH="${UBATCH:-1024}"
THREADS="${THREADS:-8}"
THREADS_BATCH="${THREADS_BATCH:-32}"
NCMOE="${NCMOE:-0}"
ALIAS="${ALIAS:-gigachat4}"
# Measured on gfx1151 at d65536 (PR #32767 build, ub 1024): f16 prefill is
# 100.4 t/s vs 79.2 for q8_0 (+27%), decode is within 3%, and q4_0 is slower
# on both (80.1 / 14.2). Use f16 for deep prefill-heavy windows, q8_0 daily.
KV_TYPE="${KV_TYPE:-}"
if [ -z "$KV_TYPE" ]; then
  if [ "$CTX" -ge 524288 ]; then KV_TYPE="f16"; else KV_TYPE="q8_0"; fi
fi
# Built-in recurrent MTP drafter (EAGLE-3 style). n-max 3 matches the model card.
MTP="${MTP:-1}"
MTP_NMAX="${MTP_NMAX:-3}"
# Stop drafting once the draft probability drops below this (0 = never stop).
MTP_PMIN="${MTP_PMIN:-0.0}"
CACHE_REUSE="${CACHE_REUSE:-0}"
# RAM prompt cache is 0 (disabled): the PR aborts in
# llama_context::state_seq_get_data -> ggml_backend_tensor_get ("tensor not
# allocated") when it saves a hybrid GDN+DSA slot. Raise once fixed upstream.
CACHE_RAM="${CACHE_RAM:-0}"
# Default for requests that omit chat_template_kwargs.reasoning. Instant mode
# is the fast default for OpenCode/agent work; set REASONING=true to restore
# the template's reasoning mode, or leave REASONING= empty for the template
# default (also reasoning).
REASONING="${REASONING:-false}"
LOG="${LOG:-$ROOT/logs/llama-server.log}"
PIDFILE="$ROOT/logs/llama-server.pid"

[ -x "$BUNDLE/llama-server" ] || { echo "runtime missing: $BUNDLE/llama-server (run scripts/get_runtime.sh)" >&2; exit 1; }
supports_gigachat4() {
  local f
  for f in "$BUNDLE"/bin/libllama.so* "$BUNDLE"/bin/llama-server; do
    [ -e "$f" ] || continue
    # grep -c (not -q) so it never closes the pipe early under `pipefail`.
    if strings "$f" 2>/dev/null | grep -c 'gigachat4' >/dev/null; then
      return 0
    fi
  done
  return 1
}
if ! supports_gigachat4; then
  echo "runtime does not support the gigachat4 architecture; run scripts/get_runtime.sh" >&2
  exit 1
fi
[ -f "$MODEL" ] || { echo "model missing: $MODEL (run scripts/download_model.sh)" >&2; exit 1; }
mkdir -p "$ROOT/logs"

# Model card: temperature 1.0, top_p 0.95. Mode is selected per request with
# chat_template_kwargs.reasoning; the template default is reasoning.
args=(
  -m "$MODEL" --alias "$ALIAS"
  --host "$HOST" --port "$PORT"
  -ngl 999 --n-cpu-moe "$NCMOE"
  -fa on
  --load-mode mmap --no-host --no-repack --fit off
  -c "$CTX" -b "$BATCH" -ub "$UBATCH"
  -ctk "$KV_TYPE" -ctv "$KV_TYPE"
  -t "$THREADS" -tb "$THREADS_BATCH" --cpu-strict 1
  --parallel 1
  --cache-ram "$CACHE_RAM"
  --jinja --reasoning-format deepseek
  --temp 1.0 --top-p 0.95 --min-p 0.0
  --metrics
)

[ "$CACHE_REUSE" -gt 0 ] && args+=( --cache-reuse "$CACHE_REUSE" )
case "$REASONING" in
  true|false) args+=( --chat-template-kwargs "{\"reasoning\": $REASONING}" ) ;;
  "") ;;
  *) echo "REASONING must be true or false" >&2; exit 1 ;;
esac
if [ "$MTP" = "1" ]; then
  args+=( --spec-type draft-mtp --spec-draft-n-max "$MTP_NMAX" )
  awk "BEGIN{exit !($MTP_PMIN > 0)}" && args+=( --spec-draft-p-min "$MTP_PMIN" )
fi

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT
echo "=== GigaChat4-37B-A4B ($QUANT) ==="
echo "model : $MODEL"
echo "ctx   : $CTX   KV: $KV_TYPE   batch: $BATCH/$UBATCH   cache-reuse: $CACHE_REUSE   cache-ram: $CACHE_RAM"
echo "MTP   : $([ "$MTP" = "1" ] && echo "draft-mtp n-max $MTP_NMAX p-min $MTP_PMIN" || echo off)"
echo "mode  : ${REASONING:-template default} (false=instant, true=reasoning)"
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo "log   : $LOG"
echo

"$BUNDLE/llama-server" "${args[@]}" "$@" 2>&1 | tee -a "$LOG"
