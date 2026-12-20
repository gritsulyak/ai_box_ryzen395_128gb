#!/usr/bin/env bash
# Qwen4-35B-A3B UD-Q4_K_XL on Gufo's Strix Halo ROCm engine.
# The existing GGUF shards are mounted read-only; Gufo uses their built-in MTP head.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
IMAGE="${IMAGE:-ghcr.io/gufo-org/toolboxes/gufo-runtime:0.40.0}"
CONTAINER_NAME="${CONTAINER_NAME:-gufo-qwen4}"
QUANT="${QUANT:-UD-Q4_K_XL}"
MODELS="$ROOT/models/Qwen4-35B-A3B-GGUF"
MODEL="${MODEL:-$MODELS/$QUANT/Qwen4-35B-A3B-$QUANT-00001-of-00002.gguf}"
MMPROJ="${MMPROJ:-$MODELS/mmproj-F16.gguf}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8083}"
. "$ROOT/../ctx_helpers.sh"
load_saved_ctx "$ROOT" CTX 262144
SESSIONS="${SESSIONS:-1}"
ALIAS="${ALIAS:-qwen4-35b-a3b}"
MTP="${MTP:-1}"
REASONING_EFFORT="${REASONING_EFFORT:-high}"
REASONING_BUDGET="${REASONING_BUDGET:--1}"
PRESERVE_THINKING="${PRESERVE_THINKING:-on}"
CACHE_RAM_BYTES="${CACHE_RAM_BYTES:-0}" # 0 = automatic, off = disable
CACHE_DISK="${CACHE_DISK:-}"
CACHE_DISK_BYTES="${CACHE_DISK_BYTES:-}"
VISION="${VISION:-0}"
LOG="${LOG:-$ROOT/logs/gufo-server.log}"
PIDFILE="$ROOT/logs/gufo-server.pid"

command -v podman >/dev/null || { echo "podman is required for Gufo" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL" >&2; exit 1; }
[ -f "${MODEL%00001-of-00002.gguf}00002-of-00002.gguf" ] || {
  echo "engram table shard missing; run scripts/download_model.sh" >&2; exit 1; }
mkdir -p "$ROOT/logs"
podman image exists "$IMAGE" || podman pull "$IMAGE"
podman rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

args=(
  serve --host "$HOST" --port "$PORT"
  llm --model "/models/$QUANT/$(basename "$MODEL")"
  --served-model-name "$ALIAS"
  --sessions "$SESSIONS" --context "$CTX"
  --preserve-thinking "$PRESERVE_THINKING"
  --temperature 1.0 --top-p 0.95 --top-k 20 --min-p 0.0
)
if [ "$MTP" = "1" ]; then
  args+=( --speculative mtp )
else
  args+=( --speculative off )
fi
if [ "$REASONING_EFFORT" = "off" ]; then
  args+=( --think off )
else
  args+=( --reasoning-effort "$REASONING_EFFORT" )
fi
[ "$REASONING_BUDGET" = "-1" ] || args+=( --reasoning-budget "$REASONING_BUDGET" )
[ "$CACHE_RAM_BYTES" = "0" ] || args+=( --cache-ram-bytes "$CACHE_RAM_BYTES" )

podman_args=(
  run --rm --name "$CONTAINER_NAME" --network host
  --userns="keep-id:uid=$(id -u),gid=$(id -g)" --group-add keep-groups
  --device /dev/kfd --device /dev/dri --ulimit memlock=-1
  -v "$MODELS:/models:ro"
)
if [ -n "$CACHE_DISK" ]; then
  mkdir -p "$CACHE_DISK"
  podman_args+=( -v "$CACHE_DISK:/cache" )
  args+=( --cache-disk /cache )
  [ -z "$CACHE_DISK_BYTES" ] || args+=( --cache-disk-bytes "$CACHE_DISK_BYTES" )
fi
if [ "$VISION" = "1" ]; then
  [ -f "$MMPROJ" ] || { echo "mmproj missing: $MMPROJ" >&2; exit 1; }
  args+=( --mmproj "/models/$(basename "$MMPROJ")" )
fi

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT
echo "=== Qwen4-35B-A3B ($QUANT) on Gufo ==="
echo "image : $IMAGE"
echo "model : $MODEL (read-only mount)"
echo "ctx   : $CTX   sessions: $SESSIONS   MTP: $MTP   reasoning: $REASONING_EFFORT"
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo "log   : $LOG"
echo

podman "${podman_args[@]}" "$IMAGE" gufo "${args[@]}" 2>&1 | tee -a "$LOG"
