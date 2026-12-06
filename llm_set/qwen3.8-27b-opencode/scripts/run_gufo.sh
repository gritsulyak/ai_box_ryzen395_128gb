#!/usr/bin/env bash
# Qwen3.8-27B + OpenCode LoRA on Gufo's Strix Halo ROCm engine (default).
# The target GGUF and the DFlash2 drafter are mounted read-only; Gufo never
# converts or rewrites the weights.  See README §Gufo for the template copy.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
IMAGE="${IMAGE:-ghcr.io/gufo-org/toolboxes/gufo-runtime:0.40.0}"
CONTAINER_NAME="${CONTAINER_NAME:-gufo-qwen27}"
QUANT="${QUANT:-Q6_K}"
MODELS="$ROOT/models/Qwen3.8-27B-opencode-adapted-GGUF"
# Gufo pins the Qwen3.8 chat template by SHA-256; the adapter's embedded
# template is an older revision, so run scripts/prepare_gufo_gguf.py once to
# make this metadata-only copy (weights are identical).
MODEL="${MODEL:-$MODELS/Qwen3.8-27B-opencode-$QUANT.gufo.gguf}"
DRAFT="${DRAFT:-$MODELS/Qwen3.8-27B-DFlash2-Q4_K_M.gguf}"
MMPROJ="${MMPROJ:-$MODELS/mmproj-Qwen3.8-27B-opencode-F16.gguf}"

HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8082}"
CTX="${CTX:-65536}"             # native is 262144; 65536 keeps agent turns snappy
SESSIONS="${SESSIONS:-1}"
ALIAS="${ALIAS:-qwen3.8-27b-opencode}"
DFLASH="${DFLASH:-1}"           # 1 = DFlash2 speculative decoding, 0 = plain AR
THINKING="${THINKING:-off}"     # adapter is trained with thinking off
REASONING_BUDGET="${REASONING_BUDGET:-4096}"
PRESERVE_THINKING="${PRESERVE_THINKING:-on}"
CACHE_RAM_BYTES="${CACHE_RAM_BYTES:-0}"   # 0 = automatic (half free RAM, max 32 GiB)
CACHE_DISK="${CACHE_DISK:-}"
CACHE_DISK_BYTES="${CACHE_DISK_BYTES:-}"
VISION="${VISION:-0}"
LOG="${LOG:-$ROOT/logs/gufo-server.log}"
PIDFILE="$ROOT/logs/gufo-server.pid"

command -v podman >/dev/null || { echo "podman is required for Gufo" >&2; exit 1; }
[ -f "$MODEL" ] || {
  echo "Gufo-compatible model missing: $MODEL" >&2
  echo "run: ./scripts/prepare_gufo_gguf.py $QUANT" >&2
  exit 1
}
if [ "$DFLASH" = "1" ]; then
  [ -f "$DRAFT" ] || { echo "DFlash2 drafter missing: $DRAFT" >&2; exit 1; }
fi
mkdir -p "$ROOT/logs"
podman image exists "$IMAGE" || podman pull "$IMAGE"
podman rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

args=(
  serve --host "$HOST" --port "$PORT"
  llm --model "/models/$(basename "$MODEL")"
  --served-model-name "$ALIAS"
  --sessions "$SESSIONS" --context "$CTX"
  --preserve-thinking "$PRESERVE_THINKING"
  --temperature 0.8 --top-p 1.0
)
if [ "$DFLASH" = "1" ]; then
  args+=( --speculative dflash2
          --dflash-model "/models/$(basename "$DRAFT")" )
else
  args+=( --speculative off )
fi
if [ "$THINKING" = "on" ]; then
  args+=( --think on )
else
  args+=( --think off )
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
echo "=== Qwen3.8-27B + OpenCode LoRA ($QUANT) on Gufo ==="
echo "image : $IMAGE"
echo "model : $MODEL (read-only mount)"
if [ "$DFLASH" = "1" ]; then
  echo "draft : $DRAFT (DFlash2)"
else
  echo "draft : off (plain AR)"
fi
echo "ctx   : $CTX   sessions: $SESSIONS   thinking: $THINKING   reasoning budget: $REASONING_BUDGET"
echo "listen: http://$HOST:$PORT/v1   alias: $ALIAS"
echo "log   : $LOG"
echo

podman "${podman_args[@]}" "$IMAGE" gufo "${args[@]}" 2>&1 | tee -a "$LOG"
