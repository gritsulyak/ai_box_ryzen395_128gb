#!/usr/bin/env bash
# NemoChonk-Nano-95B-A7B-Preview (Mistral, Unsloth UD-Q4_K_XL) on
# llama.cpp/Vulkan b13467. 95.2B total / 6.7B active MoE, hybrid GDP
# linear-attention + DSA sparse-attention, native 1M context.
# The trunk GGUF has no embedded nextn head: the standalone Q8_0 MTP sidecar
# is required and passed with --spec-draft-model.
# Tuned for best measured decode/prefill speed on gfx1151: all layers on the
# iGPU, q8_0 KV, MTP + optional ngram-mod speculation.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="$ROOT/runtime/vulkan"
QUANT="${QUANT:-UD-Q4_K_XL}"
MODELS="$ROOT/models/NemoChonk-Nano-95B-A7B-Preview-GGUF"
PREFIX="NemoChonk-Nano-95B-A7B-Preview-$QUANT"
MODEL="${MODEL:-$MODELS/$QUANT/$PREFIX-00001-of-00002.gguf}"
MODEL2="${MODEL2:-$MODELS/$QUANT/$PREFIX-00002-of-00002.gguf}"
MTP_MODEL="${MTP_MODEL:-$MODELS/mtp/mtp-NemoChonk-Nano-95B-A7B-Preview-Q8_0.gguf}"
MMPROJ="${MMPROJ:-$MODELS/mmproj/mmproj-F16.gguf}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8088}"
# Context saved from control.py lives in .ctx and applies on the next start;
# an explicit CTX=... still overrides it for one run.
if [ -z "${CTX:-}" ] && [ -r "$ROOT/.ctx" ]; then
  _saved_ctx="$(tr -d '[:space:]' < "$ROOT/.ctx" || true)"
  case "$_saved_ctx" in ''|*[!0-9]*) ;; *) CTX="$_saved_ctx" ;; esac
fi
CTX="${CTX:-262144}"           # native is 1048576; raise only if you need it
BATCH="${BATCH:-8192}"
# ubatch 2048 is shallow default; drop to the measured-safe 1024 for 512K+
# windows (amdgpu compute-ring watchdog at deep context).
if [ -z "${UBATCH:-}" ]; then
  if [ "$CTX" -ge 524288 ]; then UBATCH=1024; else UBATCH=2048; fi
fi
THREADS="${THREADS:-16}"
THREADS_BATCH="${THREADS_BATCH:-32}"
NCMOE="${NCMOE:-0}"
ALIAS="${ALIAS:-nemochonk-nano-95b-a7b}"
VISION="${VISION:-0}"
# External MTP sidecar (required for speculation; the trunk has no nextn head).
MTP="${MTP:-1}"
MTP_NMAX="${MTP_NMAX:-3}"
MTP_PMIN="${MTP_PMIN:-0.0}"
MTP_NGRAM="${MTP_NGRAM:-1}"
KV_TYPE="${KV_TYPE:-q8_0}"
CACHE_REUSE="${CACHE_REUSE:-256}"
# Optional: reasoning_effort = low|high|max (model default is high), and a
# hard cap on thinking tokens (-1 = unrestricted).
REASONING_EFFORT="${REASONING_EFFORT:-}"
REASONING_BUDGET="${REASONING_BUDGET:--1}"
LOG="${LOG:-$ROOT/logs/llama-server.log}"
PIDFILE="$ROOT/logs/llama-server.pid"

[ -x "$BUNDLE/llama-server" ] || { echo "runtime missing: $BUNDLE/llama-server" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL (run scripts/download_model.sh)" >&2; exit 1; }
[ -f "$MODEL2" ] || { echo "second shard missing: $MODEL2 (run scripts/download_model.sh)" >&2; exit 1; }
if [ "$MTP" = "1" ]; then
  [ -f "$MTP_MODEL" ] || { echo "MTP sidecar missing: $MTP_MODEL (run scripts/download_model.sh)" >&2; exit 1; }
fi
mkdir -p "$ROOT/logs"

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
  --jinja --reasoning-format deepseek
  --temp 1.0 --top-p 1.0 --min-p 0.005 --top-k 0
  --metrics
)

[ "$CACHE_REUSE" -gt 0 ] && args+=( --cache-reuse "$CACHE_REUSE" )
[ -n "$REASONING_EFFORT" ] && args+=( --reasoning-effort "$REASONING_EFFORT" )
[ "$REASONING_BUDGET" != "-1" ] && args+=( --reasoning-budget "$REASONING_BUDGET" )

# Speculative decoding: standalone MTP Q8_0 sidecar for short drafts, optional
# ngram-mod for long drafts copied out of the context (agentic edits).
if [ "$MTP" = "1" ]; then
  SPEC_TYPE="draft-mtp"
  [ "$MTP_NGRAM" = "1" ] && SPEC_TYPE="draft-mtp,ngram-mod"
  args+=( --spec-type "$SPEC_TYPE"
          --spec-draft-model "$MTP_MODEL"
          --spec-draft-ngl 999
          --spec-draft-n-max "$MTP_NMAX"
          --spec-draft-p-min "$MTP_PMIN" )
fi

if [ "$VISION" = "1" ]; then
  [ -f "$MMPROJ" ] || { echo "mmproj missing: $MMPROJ" >&2; exit 1; }
  args+=( --mmproj "$MMPROJ" )
fi

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT
echo "=== NemoChonk-Nano-95B-A7B-Preview ($QUANT) ==="
echo "model : $MODEL"
echo "mtp   : $MTP_MODEL"
echo "ctx   : $CTX   KV: $KV_TYPE   vision: $VISION   cache-reuse: $CACHE_REUSE"
if [ "$MTP" = "1" ]; then
  echo "MTP   : on (n-max $MTP_NMAX, p-min $MTP_PMIN, ngram $MTP_NGRAM)"
else
  echo "MTP   : off"
fi
[ -n "$REASONING_EFFORT" ] && echo "effort: $REASONING_EFFORT   budget: $REASONING_BUDGET"
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo "log   : $LOG"
echo

"$BUNDLE/llama-server" "${args[@]}" "$@" 2>&1 | tee -a "$LOG"
