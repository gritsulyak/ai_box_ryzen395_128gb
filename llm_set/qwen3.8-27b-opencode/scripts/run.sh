#!/usr/bin/env bash
# Qwen3.8-27B + OpenCode LoRA on strix-halo-llamacpp (Vulkan, gfx1151).
# Tuned for OpenCode agentic coding: MTP + ngram speculative decoding, unified
# KV with a 16 GiB prompt cache, 64k context. See README §MTP and §Prompt cache.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="$ROOT/runtime/vulkan"
MODELS="$ROOT/models/Qwen3.8-27B-opencode-adapted-GGUF"
QUANT="${QUANT:-Q6_K}"
MODEL="${MODEL:-$MODELS/Qwen3.8-27B-opencode-$QUANT.gguf}"
MMPROJ="${MMPROJ:-$MODELS/mmproj-Qwen3.8-27B-opencode-F16.gguf}"
# Empty = use the chat template embedded in the GGUF (what the adapter author tested).
TEMPLATE="${TEMPLATE:-}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8082}"
CTX="${CTX:-65536}"            # 262144 also fits; 65536 keeps agent turns snappy
BATCH="${BATCH:-2048}"
UBATCH="${UBATCH:-1024}"
THREADS="${THREADS:-16}"
THREADS_BATCH="${THREADS_BATCH:-32}"
ALIAS="${ALIAS:-qwen3.8-27b-opencode}"
VISION="${VISION:-0}"
# Embedded MTP head (blk.64.nextn.*) + ngram-mod for context-copied edits.
MTP="${MTP:-1}"
MTP_NMAX="${MTP_NMAX:-4}"
MTP_PMIN="${MTP_PMIN:-0.7}"
MTP_VOCAB="${MTP_VOCAB:-65536}"
MTP_NGRAM="${MTP_NGRAM:-1}"
# The adapter is trained with thinking off. THINKING=on re-enables it; in both
# cases prior reasoning is preserved in the prompt and capped by the budget.
THINKING="${THINKING:-off}"
REASONING_BUDGET="${REASONING_BUDGET:-4096}"
CACHE_RAM="${CACHE_RAM:-16384}"        # MiB of host RAM for the prompt cache
LOG="${LOG:-$ROOT/logs/llama-server.log}"
PIDFILE="$ROOT/logs/llama-server.pid"

[ -x "$BUNDLE/llama-server" ] || { echo "runtime missing: $BUNDLE/llama-server" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL (run QUANT=$QUANT scripts/download_model.sh)" >&2; exit 1; }
mkdir -p "$ROOT/logs"

if [ "$THINKING" = "on" ]; then
  KWARGS='{"enable_thinking": true, "preserve_thinking": true}'
else
  KWARGS='{"enable_thinking": false, "preserve_thinking": true}'
fi

args=(
  -m "$MODEL" --alias "$ALIAS"
  --host "$HOST" --port "$PORT"
  -ngl 999
  -fa on --no-mmap --no-repack --fit off
  -c "$CTX" -b "$BATCH" -ub "$UBATCH"
  -ctk q8_0 -ctv q8_0
  # one shared KV buffer + a host-side prompt cache: repeat agent prefixes are
  # reused instead of re-prefilled (idle slots are cached by default)
  --kv-unified --cache-ram "$CACHE_RAM"
  -t "$THREADS" -tb "$THREADS_BATCH" --cpu-strict 1
  --parallel 1
  --jinja --reasoning-format deepseek
  --chat-template-kwargs "$KWARGS"
  --reasoning-budget "$REASONING_BUDGET"
  --temp 0.8 --top-p 1.0
  --metrics
)

[ -n "$TEMPLATE" ] && args+=( --chat-template-file "$TEMPLATE" )
if [ "$MTP" = "1" ]; then
  SPEC_TYPE="draft-mtp"
  [ "$MTP_NGRAM" = "1" ] && SPEC_TYPE="draft-mtp,ngram-mod"
  args+=( --spec-type "$SPEC_TYPE"
          --spec-draft-n-max "$MTP_NMAX"
          --spec-draft-p-min "$MTP_PMIN"
          --spec-draft-mtp-vocab "$MTP_VOCAB" )
fi
if [ "$VISION" = "1" ]; then
  [ -f "$MMPROJ" ] || { echo "mmproj missing: $MMPROJ" >&2; exit 1; }
  args+=( --mmproj "$MMPROJ" )
fi

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT
echo "=== Qwen3.8-27B + OpenCode LoRA ($QUANT) ==="
echo "model : $MODEL"
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS   ctx: $CTX   vision: $VISION"
echo "cache : unified KV, q8_0, prompt cache $CACHE_RAM MiB   thinking: $THINKING (budget $REASONING_BUDGET)"
if [ "$MTP" = "1" ]; then
  echo "MTP   : on (n-max $MTP_NMAX, p-min $MTP_PMIN, draft vocab $MTP_VOCAB, ngram $MTP_NGRAM)"
else
  echo "MTP   : off"
fi
echo "template: ${TEMPLATE:-<embedded>}"
"$BUNDLE/llama-server" "${args[@]}" "$@" 2>&1 | tee -a "$LOG"
