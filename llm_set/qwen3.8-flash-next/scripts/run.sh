#!/usr/bin/env bash
# Launch llama.cpp (strix-halo Vulkan build) serving Qwen3.8-Flash-Next.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"

BUNDLE="$ROOT/runtime/vulkan"
MODELS="$ROOT/models/Qwen3.8-Flash-Next-GGUF"
MODEL="${MODEL:-$MODELS/UD-Q4_K_XL/Qwen3.8-Flash-Next-UD-Q4_K_XL-00001-of-00004.gguf}"
MTP_MODEL="${MTP_MODEL:-$MODELS/MTP/mtp-Qwen3.8-Flash-Next-shared-Q8_0.gguf}"
MMPROJ="${MMPROJ:-$MODELS/mmproj-BF16.gguf}"
TEMPLATE="${TEMPLATE:-$ROOT/config/chat_template.jinja}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8080}"
. "$ROOT/../ctx_helpers.sh"
load_saved_ctx "$ROOT" CTX 262144
BATCH="${BATCH:-2048}"
UBATCH="${UBATCH:-1024}"
THREADS="${THREADS:-16}"
THREADS_BATCH="${THREADS_BATCH:-32}"
NCMOE="${NCMOE:-0}"
ALIAS="${ALIAS:-qwen3.8-flash-next}"
MTP="${MTP:-1}"
MTP_NMAX="${MTP_NMAX:-3}"
MTP_PMIN="${MTP_PMIN:-0.0}"
MTP_VOCAB="${MTP_VOCAB:-65536}"
# ngram-mod measured ~3 % slower on this model (unlike Qwen27/Ornith), so opt-in.
MTP_NGRAM="${MTP_NGRAM:-0}"
VISION="${VISION:-0}"
LOG="${LOG:-$ROOT/logs/llama-server.log}"
PIDFILE="$ROOT/logs/llama-server.pid"

[ -x "$BUNDLE/llama-server" ] || { echo "runtime missing: $BUNDLE/llama-server" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL (run scripts/download_model.sh)" >&2; exit 1; }
mkdir -p "$ROOT/logs"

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
  --jinja --chat-template-file "$TEMPLATE"
  --chat-template-kwargs '{"preserve_thinking":true}'
  --reasoning-format deepseek
  --temp 1.0 --top-p 0.95 --top-k 20 --min-p 0.0
  --metrics
)

if [ "$MTP" = "1" ]; then
  [ -f "$MTP_MODEL" ] || { echo "MTP file missing: $MTP_MODEL" >&2; exit 1; }
  SPEC_TYPE="draft-mtp"
  [ "$MTP_NGRAM" = "1" ] && SPEC_TYPE="draft-mtp,ngram-mod"
  args+=( --spec-type "$SPEC_TYPE" --spec-draft-model "$MTP_MODEL"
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
echo "=== Qwen3.8-Flash-Next ==="
echo "model : $MODEL"
echo "ctx   : $CTX   KV: q8_0   vision: $VISION"
if [ "$MTP" = "1" ]; then
  echo "MTP   : on (n-max $MTP_NMAX, p-min $MTP_PMIN, draft vocab $MTP_VOCAB, ngram $MTP_NGRAM)"
else
  echo "MTP   : off"
fi
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo "log   : $LOG"
echo

"$BUNDLE/llama-server" "${args[@]}" "$@" 2>&1 | tee -a "$LOG"
