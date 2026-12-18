#!/usr/bin/env bash
# Qwen4-35B-A3B Fable-5 Coding Distill (Q4_K_M, MoE 3B active, hybrid
# Gated-DeltaNet + sparse attention, embedded MTP head) on llama.cpp/Vulkan.
# The Fable-5 GGUF omits the frozen engram/PLE table; it is passed via --ple
# (hard-linked IQ4_NL table from the base Qwen4 stack by default).
# Tuned for best measured decode/prefill speed on gfx1151: Gufo-style shallow
# defaults from the base Qwen4 stack, MTP + ngram-mod speculation, q8_0 KV.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="$ROOT/runtime/vulkan"
QUANT="${QUANT:-Q4_K_M}"
MODELS="$ROOT/models/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF"
MODEL="${MODEL:-$MODELS/Qwen4-35B-A3B-Fable-5-Coding-Distilled-GGUF-$QUANT.gguf}"
ENGRAM="${ENGRAM:-$MODELS/engram/Qwen4-35B-A3B-engram-IQ4_NL.gguf}"
MMPROJ="${MMPROJ:-$MODELS/mmproj-F16.gguf}"
# Empty = use the chat template embedded in the GGUF.
TEMPLATE="${TEMPLATE:-}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8087}"
CTX="${CTX:-262144}"           # native is 1048576; raise only if you need it
BATCH="${BATCH:-8192}"
# ubatch 2048 is fastest shallow, but on gfx1151 large ubatches can trip the
# amdgpu compute-ring watchdog at deep context. Default to 2048 shallow and the
# measured-safe 1024 for 512K+ windows.
if [ -z "${UBATCH:-}" ]; then
  if [ "$CTX" -ge 524288 ]; then UBATCH=1024; else UBATCH=2048; fi
fi
THREADS="${THREADS:-16}"
THREADS_BATCH="${THREADS_BATCH:-32}"
NCMOE="${NCMOE:-0}"
ALIAS="${ALIAS:-qwen4-fable-5}"
VISION="${VISION:-0}"
# MTP is embedded in the base Qwen4 quant (qwen4exp.nextn_predict_layers = 1).
MTP="${MTP:-1}"
MTP_NMAX="${MTP_NMAX:-3}"
MTP_PMIN="${MTP_PMIN:-0.0}"
MTP_VOCAB="${MTP_VOCAB:-65536}"
MTP_NGRAM="${MTP_NGRAM:-1}"
CACHE_REUSE="${CACHE_REUSE:-256}"
# Optional: reasoning_effort = xhigh|high|low|off (model default is high),
# and a hard cap on thinking tokens (-1 = unrestricted).
REASONING_EFFORT="${REASONING_EFFORT:-}"
REASONING_BUDGET="${REASONING_BUDGET:--1}"
LOG="${LOG:-$ROOT/logs/llama-server.log}"
PIDFILE="$ROOT/logs/llama-server.pid"

[ -x "$BUNDLE/llama-server" ] || { echo "runtime missing: $BUNDLE/llama-server" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL (run scripts/download_model.sh)" >&2; exit 1; }
[ -f "$ENGRAM" ] || {
  echo "engram/PLE table missing: $ENGRAM" >&2
  echo "run scripts/download_model.sh (Qwen4 needs the --ple table)" >&2; exit 1; }
mkdir -p "$ROOT/logs"

args=(
  -m "$MODEL" --alias "$ALIAS"
  --ple "$ENGRAM"
  --host "$HOST" --port "$PORT"
  -ngl 999 --n-cpu-moe "$NCMOE"
  -fa on
  --load-mode mmap --no-host --no-repack --fit off
  # the 20.5B-value n-gram table stays in system RAM, gathered 16 rows per token
  -ot per_layer_token_embd.weight=CPU
  -c "$CTX" -b "$BATCH" -ub "$UBATCH"
  -ctk q8_0 -ctv q8_0
  -t "$THREADS" -tb "$THREADS_BATCH" --cpu-strict 1
  --parallel 1
  --jinja --reasoning-format deepseek
  --temp 1.0 --top-p 0.95 --top-k 20 --min-p 0.0
  --metrics
)

[ -n "$TEMPLATE" ] && args+=( --chat-template-file "$TEMPLATE" )
[ "$CACHE_REUSE" -gt 0 ] && args+=( --cache-reuse "$CACHE_REUSE" )
[ -n "$REASONING_EFFORT" ] && args+=( --chat-template-kwargs "{\"reasoning_effort\":\"$REASONING_EFFORT\"}" )
[ "$REASONING_BUDGET" != "-1" ] && args+=( --reasoning-budget "$REASONING_BUDGET" )

# Speculative decoding: embedded MTP head for short drafts, ngram-mod for long
# drafts copied out of the context (agentic edits).
if [ "$MTP" = "1" ]; then
  SPEC_TYPE="draft-mtp"
  [ "$MTP_NGRAM" = "1" ] && SPEC_TYPE="draft-mtp,ngram-mod"
  args+=( --spec-type "$SPEC_TYPE"
          --spec-draft-n-max "$MTP_NMAX"
          --spec-draft-p-min "$MTP_PMIN" )
  # Fork-only knob (limits the draft logits to the first N token ids). Upstream
  # builds do not have it, so only pass it when the running binary supports it.
  if "$BUNDLE/llama-server" --help 2>&1 | grep -q -- '--spec-draft-mtp-vocab'; then
    args+=( --spec-draft-mtp-vocab "$MTP_VOCAB" )
  fi
fi
if [ "$VISION" = "1" ]; then
  [ -f "$MMPROJ" ] || { echo "mmproj missing: $MMPROJ" >&2; exit 1; }
  args+=( --mmproj "$MMPROJ" )
fi

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT
echo "=== Qwen4-35B-A3B Fable-5 Coding Distill ($QUANT) ==="
echo "model : $MODEL"
echo "engram: $ENGRAM"
echo "ctx   : $CTX   KV: q8_0   vision: $VISION   cache-reuse: $CACHE_REUSE"
if [ "$MTP" = "1" ]; then
  echo "MTP   : on (n-max $MTP_NMAX, p-min $MTP_PMIN, draft vocab $MTP_VOCAB, ngram $MTP_NGRAM)"
else
  echo "MTP   : off"
fi
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo "log   : $LOG"
echo

"$BUNDLE/llama-server" "${args[@]}" "$@" 2>&1 | tee -a "$LOG"
