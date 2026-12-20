#!/usr/bin/env bash
# Muse Glimmer 1.5 30B (Meta, dense multimodal, 52 layers, local/global
# attention, native 1M context) on llama.cpp/Vulkan b13548 (gfx1151).
# Tuned for best decode/prefill on Strix Halo: all layers on the iGPU, SWA-aware
# f16 KV (39 local layers keep a 2048-token window, 13 are global, so 256K KV
# is ~3.3 GiB and 1M KV is ~13.1 GiB), flash attention, DFlash-2 speculation.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="${BUNDLE:-$ROOT/runtime/vulkan}"
QUANT="${QUANT:-UD-Q4_K_XL}"
MODELS="$ROOT/models/Muse-Glimmer-1.5-30B-GGUF"

case "$QUANT" in
  UD-Q4_K_XL|UD-Q5_K_M|UD-Q5_K_XL|UD-Q6_K_XL)
    TARGET="$MODELS/$QUANT/Muse-Glimmer-1.5-30B-$QUANT.gguf"
    DFLASH_QUANT="${DFLASH_QUANT:-Q4_K_M}"
    DFLASH_MODEL="${DFLASH_MODEL:-$MODELS/dflash/dflash-Muse-Glimmer-1.5-30B-$DFLASH_QUANT.gguf}"
    MMPROJ_QUANT="${MMPROJ_QUANT:-Q4_K_M}"
    MMPROJ_PATH="${MMPROJ_PATH:-$MODELS/mmproj/mmproj-Muse-Glimmer-1.5-30B-$MMPROJ_QUANT.gguf}"
    ;;
  Q4_K_M|Q8_0|BF16)
    TARGET="$MODELS/$QUANT/Muse-Glimmer-1.5-30B-$QUANT.gguf"
    DFLASH_QUANT="${DFLASH_QUANT:-Q8_0}"
    DFLASH_MODEL="${DFLASH_MODEL:-$MODELS/dflash/dflash-Muse-Glimmer-1.5-30B-$DFLASH_QUANT.gguf}"
    MMPROJ_QUANT="${MMPROJ_QUANT:-Q8_0}"
    MMPROJ_PATH="${MMPROJ_PATH:-$MODELS/mmproj/mmproj-Muse-Glimmer-1.5-30B-$MMPROJ_QUANT.gguf}"
    ;;
  *)
    echo "QUANT=$QUANT is not supported; pick UD-Q4_K_XL, UD-Q5_K_M, UD-Q5_K_XL, UD-Q6_K_XL, Q4_K_M, Q8_0 or BF16" >&2
    exit 2 ;;
esac
MODEL="${MODEL:-$TARGET}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8089}"
# Context saved from control.py lives in .ctx and applies on the next start;
# an explicit CTX=... still overrides it for one run.
if [ -z "${CTX:-}" ] && [ -r "$ROOT/.ctx" ]; then
  _saved_ctx="$(tr -d '[:space:]' < "$ROOT/.ctx" || true)"
  case "$_saved_ctx" in ''|*[!0-9]*) ;; *) CTX="$_saved_ctx" ;; esac
fi
CTX="${CTX:-262144}"           # native is 1048576; raise only if you need it
BATCH="${BATCH:-8192}"
# ubatch 1024 is the largest measured-safe value on gfx1151 for deep prompts
# (ubatch 2048 can trip the amdgpu compute-ring watchdog from ~64K depth).
UBATCH="${UBATCH:-1024}"
THREADS="${THREADS:-8}"
THREADS_BATCH="${THREADS_BATCH:-32}"
ALIAS="${ALIAS:-muse-glimmer-1.5-30b}"
VISION="${VISION:-0}"
# f16 KV by default: with 39 local SWA-2048 layers + 13 global layers the
# 256K cache is ~3.3 GiB, and f16 avoids q8 dequant overhead on prefill.
# KV_TYPE=q8_0 cuts it to ~1.8 GiB at 256K (~7.0 GiB at 1M) for 1M headroom.
KV_TYPE="${KV_TYPE:-f16}"
# DFlash-2 speculative decoding (2.8B block-diffusion drafter, ~1.9 GB).
DFLASH_ON="${DFLASH_ON:-1}"
DFLASH_NMAX="${DFLASH_NMAX:-7}"
DFLASH_PMIN="${DFLASH_PMIN:-0.0}"
DFLASH_SAMPLING="${DFLASH_SAMPLING:-greedy}"
# cache-reuse is rejected ("not supported by this context") on this hybrid
# SWA context; prompt-prefix caching still works, this extra KV-shift option does not.
CACHE_REUSE="${CACHE_REUSE:-0}"
# Optional reasoning_effort = low|medium|high|xhigh (model default xhigh), and
# a hard cap on thinking tokens (-1 = unrestricted).
REASONING_EFFORT="${REASONING_EFFORT:-xhigh}"
REASONING_BUDGET="${REASONING_BUDGET:--1}"
LOG="${LOG:-$ROOT/logs/llama-server.log}"
PIDFILE="$ROOT/logs/llama-server.pid"

[ -x "$BUNDLE/llama-server" ] || { echo "runtime missing: $BUNDLE/llama-server (run scripts/get_runtime.sh)" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL (run scripts/download_model.sh)" >&2; exit 1; }
if [ "$DFLASH_ON" = "1" ]; then
  [ -f "$DFLASH_MODEL" ] || { echo "DFlash-2 drafter missing: $DFLASH_MODEL (run scripts/download_model.sh)" >&2; exit 1; }
fi
if [ "$VISION" = "1" ]; then
  [ -f "$MMPROJ_PATH" ] || { echo "mmproj missing: $MMPROJ_PATH (run scripts/download_model.sh)" >&2; exit 1; }
fi
mkdir -p "$ROOT/logs"

args=(
  -m "$MODEL" --alias "$ALIAS"
  --host "$HOST" --port "$PORT"
  -ngl 999
  -fa on
  --load-mode mmap --no-host --no-repack --fit off
  -c "$CTX" -b "$BATCH" -ub "$UBATCH"
  -ctk "$KV_TYPE" -ctv "$KV_TYPE"
  -t "$THREADS" -tb "$THREADS_BATCH" --cpu-strict 1
  --parallel 1
  --jinja --reasoning-format deepseek
  --temp 1.0 --top-p 0.95 --top-k 64 --min-p 0.0
  --metrics
)

[ "$CACHE_REUSE" -gt 0 ] && args+=( --cache-reuse "$CACHE_REUSE" )
[ -n "$REASONING_EFFORT" ] && args+=( --reasoning-effort "$REASONING_EFFORT" )
[ "$REASONING_BUDGET" != "-1" ] && args+=( --reasoning-budget "$REASONING_BUDGET" )

# Speculative decoding: DFlash-2 drafts a whole block per forward pass.
if [ "$DFLASH_ON" = "1" ]; then
  args+=( --spec-type draft-dflash2
          --spec-draft-model "$DFLASH_MODEL"
          --spec-draft-ngl 999
          --spec-draft-n-max "$DFLASH_NMAX"
          --spec-draft-p-min "$DFLASH_PMIN"
          --spec-draft-sampling "$DFLASH_SAMPLING" )
fi

if [ "$VISION" = "1" ]; then
  args+=( --mmproj "$MMPROJ_PATH" )
fi

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT
echo "=== Muse Glimmer 1.5 30B ($QUANT) ==="
echo "model : $MODEL"
echo "ctx   : $CTX   KV: $KV_TYPE   batch: $BATCH/$UBATCH   vision: $VISION   cache-reuse: $CACHE_REUSE"
if [ "$DFLASH_ON" = "1" ]; then
  echo "spec  : DFlash-2 on (n-max $DFLASH_NMAX, p-min $DFLASH_PMIN, sampling $DFLASH_SAMPLING, drafter $DFLASH_QUANT)"
else
  echo "spec  : off"
fi
echo "effort: ${REASONING_EFFORT:-default}   budget: $REASONING_BUDGET"
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo "log   : $LOG"
echo

"$BUNDLE/llama-server" "${args[@]}" "$@" 2>&1 | tee -a "$LOG"
