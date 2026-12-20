#!/usr/bin/env bash
# Inkling-2-Mini on Gufo's Strix Halo engine (default engine).
# The Unsloth root GGUF is mounted read-only; Gufo's built-in inkling2 extension
# reads that layout, so no conversion is needed.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
IMAGE="${IMAGE:-ghcr.io/gufo-org/toolboxes/gufo-runtime:0.40.0}"
CONTAINER_NAME="${CONTAINER_NAME:-gufo-inkling}"
QUANT="${QUANT:-UD-Q4_K_XL}"
MODELS="$ROOT/models/Inkling-2-Mini-GGUF"
MODEL="${MODEL:-$MODELS/$QUANT/Inkling-2-Mini-$QUANT.gguf}"
MMPROJ="${MMPROJ:-$MODELS/$QUANT/mmproj-BF16.gguf}"
DRAFT="${DRAFT:-$MODELS/$QUANT/Inkling-2-Mini-DFlash2-Q4_K_M.gguf}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8084}"
. "$ROOT/../ctx_helpers.sh"
load_saved_ctx "$ROOT" CTX 262144
SESSIONS="${SESSIONS:-1}"
ALIAS="${ALIAS:-inkling-2-mini}"
SPEC="${SPEC:-dflash2}"         # dflash2 = Gufo DFlash2; off = no speculation
REASONING_EFFORT="${REASONING_EFFORT:-high}"   # none|minimal|low|medium|high|xhigh|max
REASONING_BUDGET="${REASONING_BUDGET:--1}"
PRESERVE_THINKING="${PRESERVE_THINKING:-on}"
CACHE_RAM_BYTES="${CACHE_RAM_BYTES:-0}"        # 0 = automatic
CACHE_DISK="${CACHE_DISK:-}"
CACHE_DISK_BYTES="${CACHE_DISK_BYTES:-}"
VISION="${VISION:-0}"
LOG="${LOG:-$ROOT/logs/gufo-server.log}"
PIDFILE="$ROOT/logs/gufo-server.pid"

command -v podman >/dev/null || { echo "podman is required for Gufo" >&2; exit 1; }
[ -f "$MODEL" ] || { echo "model missing: $MODEL (run scripts/download_model.sh)" >&2; exit 1; }
mkdir -p "$ROOT/logs"
podman image exists "$IMAGE" || podman pull "$IMAGE"
podman rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

# Inkling 2 card: temperature 1.0, no truncation (top-p 1, top-k off, min-p 0).
args=(
  serve --host "$HOST" --port "$PORT"
  llm --model "/models/$QUANT/$(basename "$MODEL")"
  --served-model-name "$ALIAS"
  --sessions "$SESSIONS" --context "$CTX"
  --preserve-thinking "$PRESERVE_THINKING"
  --temperature 1.0 --top-p 1.0 --top-k 0 --min-p 0.0
)
case "$SPEC" in
  "") ;;
  off) args+=( --speculative off ) ;;
  dflash2)
    [ -f "$DRAFT" ] || {
      echo "DFlash2 drafter missing: $DRAFT" >&2
      echo "run scripts/download_model.sh (or set DRAFT=...)" >&2; exit 1;
    }
    args+=( --speculative dflash2
            --dflash-model "/models/$QUANT/$(basename "$DRAFT")" )
    ;;
  *) echo "SPEC must be dflash2 or off" >&2; exit 2 ;;
esac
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
  args+=( --mmproj "/models/$QUANT/$(basename "$MMPROJ")" )
fi

echo $$ > "$PIDFILE"
trap 'rm -f "$PIDFILE"' EXIT
echo "=== Inkling-2-Mini ($QUANT) on Gufo ==="
echo "image : $IMAGE"
echo "model : $MODEL (read-only mount)"
echo "ctx   : $CTX   sessions: $SESSIONS   spec: ${SPEC:-default}   reasoning: $REASONING_EFFORT"
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo "log   : $LOG"
echo

podman "${podman_args[@]}" "$IMAGE" gufo "${args[@]}" 2>&1 | tee -a "$LOG"
