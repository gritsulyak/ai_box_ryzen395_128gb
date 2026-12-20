#!/usr/bin/env bash
# Ornith-1.5-122B (MoE, ~10B active) on strix-halo-llamacpp (Vulkan, gfx1151).
# Weights: Unsloth dynamic quant (UD-Q4_K_XL default; QUANT=UD-Q3_K_XL for the
# smaller/faster rung), sharded GGUF.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
BUNDLE="$ROOT/runtime/vulkan"
MODELS="$ROOT/models/Ornith-1.5-122B-GGUF"
# Unsloth dynamic quant, sharded GGUF; llama.cpp auto-loads the sibling shards.
QUANT="${QUANT:-UD-Q4_K_XL}"
SHARDS="${SHARDS:-3}"
MODEL="${MODEL:-$MODELS/$QUANT/Ornith-1.5-122B-$QUANT-00001-of-$(printf '%05d' "$SHARDS").gguf}"
MMPROJ="${MMPROJ:-$MODELS/mmproj-BF16.gguf}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8081}"
. "$ROOT/../ctx_helpers.sh"
load_saved_ctx "$ROOT" CTX 262144
BATCH="${BATCH:-2048}"
UBATCH="${UBATCH:-1024}"
THREADS="${THREADS:-16}"
THREADS_BATCH="${THREADS_BATCH:-32}"
NCMOE="${NCMOE:-0}"
ALIAS="${ALIAS:-ornith-1.5-122b}"
# q8_0 is the quality default. The GigaChat4 KV A/B (f16 prefill +27% vs q8,
# q4 slower on both) is architecture-specific and measured on a different
# runtime; there is no equivalent data for this stack, so do not auto-downgrade.
# Override explicitly with KV_TYPE=q4_0 when cache size/bandwidth matters more.
KV_TYPE="${KV_TYPE:-q8_0}"
VISION="${VISION:-0}"
# MTP: the GGUF embeds a nextn draft head (blk.48.nextn.*), so no sidecar is needed.
# n-max 2 + a 64k draft vocabulary measured fastest on this box; see README §MTP.
MTP="${MTP:-1}"
MTP_NMAX="${MTP_NMAX:-2}"
MTP_PMIN="${MTP_PMIN:-0.0}"
MTP_VOCAB="${MTP_VOCAB:-65536}"
MTP_NGRAM="${MTP_NGRAM:-1}"
LOG="${LOG:-$ROOT/logs/llama-server.log}"
PIDFILE="$ROOT/logs/llama-server.pid"

[ -x "$BUNDLE/llama-server" ] || { echo "runtime missing: $BUNDLE/llama-server" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL (run scripts/download_model.sh)" >&2; exit 1; }
mkdir -p "$ROOT/logs"

args=(
  -m "$MODEL" --alias "$ALIAS"
  --host "$HOST" --port "$PORT"
  -ngl 999 --n-cpu-moe "$NCMOE"
  --no-mmap
  -fa on --no-repack --fit off
  -c "$CTX" -b "$BATCH" -ub "$UBATCH"
  -ctk "$KV_TYPE" -ctv "$KV_TYPE"
  -t "$THREADS" -tb "$THREADS_BATCH" --cpu-strict 1
  --parallel 1
  --jinja --reasoning-format deepseek
  --temp 1.0 --top-p 0.95 --top-k 20 --min-p 0.0
  --metrics
)

# Speculative decoding with the embedded MTP head; ngram-mod adds long drafts
# copied from the context (agentic edits) on top of the MTP head's short drafts.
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
echo "=== Ornith-1.5-122B $QUANT ==="
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS   ctx: $CTX   KV: $KV_TYPE   vision: $VISION"
if [ "$MTP" = "1" ]; then
  echo "MTP   : on (n-max $MTP_NMAX, p-min $MTP_PMIN, draft vocab $MTP_VOCAB, ngram $MTP_NGRAM)"
else
  echo "MTP   : off"
fi
"$BUNDLE/llama-server" "${args[@]}" "$@" 2>&1 | tee -a "$LOG"
